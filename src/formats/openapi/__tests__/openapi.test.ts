import { detectFormat, getPotentialFormatMatches } from "../../index";
import { buildCurlCommand } from "../utils/curlGenerator";
import { normalizeOpenApi } from "../utils/normalizeOpenApi";
import { parseOpenApiDocument } from "../utils/parseOpenApiDocument";
import { buildCurlRequestImport } from "../utils/requestArtifacts";
import { buildRestClientRequest } from "../utils/restClientExport";

const openApiYaml = `openapi: 3.1.0
info:
  title: Test API
  version: 1.0.0
servers:
  - url: https://api.example.test
paths:
  /users:
    get:
      operationId: listUsers
      tags: [users]
      responses:
        "200":
          description: OK
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/User"
components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
  schemas:
    User:
      type: object
      required: [id]
      properties:
        id:
          type: string
`;

describe("OpenAPI format", () => {
  test("detects OpenAPI YAML above generic YAML", () => {
    expect(detectFormat(openApiYaml)).toBe("openapi");
    expect(getPotentialFormatMatches(openApiYaml, 3)[0].id).toBe("openapi");
  });

  test("parses OpenAPI YAML and normalizes operations and schemas", () => {
    const parsed = parseOpenApiDocument(openApiYaml);
    expect(parsed.format).toBe("yaml");
    expect(parsed.data).toBeTruthy();

    const model = normalizeOpenApi(parsed.data!, parsed.format);
    expect(model.title).toBe("Test API");
    expect(model.operations).toHaveLength(1);
    expect(model.operations[0].referencedSchemas).toContain("User");
    expect(model.schemas[0].properties[0]).toMatchObject({ name: "id", required: true, type: "string" });
  });

  test("normalizes Swagger 2.0 JSON", () => {
    const parsed = parseOpenApiDocument(JSON.stringify({
      swagger: "2.0",
      info: { title: "Legacy API", version: "2.0.0" },
      host: "legacy.example.test",
      basePath: "/api",
      securityDefinitions: { apiKey: { type: "apiKey", in: "header", name: "X-API-Key" } },
      paths: {
        "/pets": {
          post: {
            operationId: "createPet",
            parameters: [{ name: "body", in: "body", schema: { $ref: "#/definitions/Pet" } }],
            responses: { "201": { description: "Created", schema: { $ref: "#/definitions/Pet" } } },
          },
        },
      },
      definitions: {
        Pet: { type: "object", properties: { name: { type: "string" } } },
      },
    }));

    const model = normalizeOpenApi(parsed.data!, parsed.format);
    expect(model.specVersion).toBe("Swagger 2.0");
    expect(model.servers[0].url).toBe("https://legacy.example.test/api");
    expect(model.securitySchemes[0].name).toBe("apiKey");
    expect(model.operations[0].requestBody[0].schemaRefs).toContain("Pet");
  });

  test("builds cURL command for an operation", () => {
    const parsed = parseOpenApiDocument(openApiYaml);
    const model = normalizeOpenApi(parsed.data!, parsed.format);
    const curl = buildCurlCommand(model.operations[0], model.servers[0]);
    expect(curl).toContain("curl -X GET");
    expect(curl).toContain("https://api.example.test/users");
  });

  test("merges parameter overrides and generates request URLs with path and query placeholders", () => {
    const parsed = parseOpenApiDocument(JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Users", version: "1.0.0" },
      servers: [{ url: "https://api.example.test/v1" }],
      paths: {
        "/users/{id}": {
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "include", in: "query", schema: { type: "string", default: "profile" } },
          ],
          get: {
            operationId: "getUser",
            parameters: [
              { name: "include", in: "query", schema: { type: "string" }, description: "Override" },
              { name: "trace", in: "query", schema: { type: "boolean" } },
            ],
            responses: { "200": { description: "OK" } },
          },
        },
      },
    }));

    const model = normalizeOpenApi(parsed.data!, parsed.format);
    const operation = model.operations[0];
    expect(operation.parameters.map((parameter) => `${parameter.in}:${parameter.name}`)).toEqual([
      "path:id",
      "query:include",
      "query:trace",
    ]);
    expect(operation.parameters.find((parameter) => parameter.name === "include")?.description).toBe("Override");

    const curl = buildCurlCommand(operation, model.servers[0]);
    const rest = buildRestClientRequest(operation, model.servers[0]);
    expect(curl).toContain("https://api.example.test/v1/users/<id>?include=<include>&trace=<trace>");
    expect(rest).toContain("GET https://api.example.test/v1/users/<id>?include=<include>&trace=<trace>");
  });

  test("normalizes array item refs and types in schemas", () => {
    const parsed = parseOpenApiDocument(JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Arrays", version: "1.0.0" },
      paths: {},
      components: {
        schemas: {
          UserList: {
            type: "array",
            items: { $ref: "#/components/schemas/User" },
          },
          Group: {
            type: "object",
            properties: {
              members: {
                type: "array",
                items: { $ref: "#/components/schemas/User" },
              },
              tags: {
                type: "array",
                items: { type: "string" },
              },
            },
          },
          User: { type: "object" },
        },
      },
    }));

    const model = normalizeOpenApi(parsed.data!, parsed.format);
    expect(model.schemas.find((schema) => schema.name === "UserList")).toMatchObject({
      type: "array",
      itemsRef: "User",
    });
    expect(model.schemas.find((schema) => schema.name === "Group")?.properties).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "members", type: "array", itemsRef: "User" }),
        expect.objectContaining({ name: "tags", type: "array", itemsType: "string" }),
      ]),
    );
  });
});

describe("request bodies described only by a schema", () => {
  const buildModel = (requestBody: unknown, components: Record<string, unknown> = {}) => {
    const parsed = parseOpenApiDocument(JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Orders", version: "1.0.0" },
      servers: [{ url: "https://api.example.test" }],
      paths: { "/orders": { post: { requestBody, responses: { "201": { description: "Created" } } } } },
      components,
    }));
    return normalizeOpenApi(parsed.data!, parsed.format);
  };

  const jsonBody = (schema: unknown, extra: Record<string, unknown> = {}) => ({
    content: { "application/json": { schema, ...extra } },
  });

  const bodiesFor = (model: ReturnType<typeof buildModel>) => {
    const operation = model.operations[0];
    const server = model.servers[0];
    return {
      imported: JSON.parse(buildCurlRequestImport(operation, server).body!),
      curl: buildCurlCommand(operation, server),
      rest: buildRestClientRequest(operation, server),
    };
  };

  const orderSchemas = {
    schemas: {
      CreateOrder: {
        type: "object",
        properties: {
          sku: { type: "string", example: "KB-01" },
          quantity: { type: "integer" },
          gift: { type: "boolean" },
          priority: { type: "string", enum: ["normal", "rush"] },
          address: { $ref: "#/components/schemas/Address" },
          tags: { type: "array", items: { type: "string" } },
          id: { type: "string", readOnly: true },
        },
      },
      Address: { type: "object", properties: { city: { type: "string", default: "London" } } },
    },
  };

  const expectedOrder = {
    sku: "KB-01",
    quantity: 0,
    gift: true,
    priority: "normal",
    address: { city: "London" },
    tags: ["string"],
  };

  test("fills a $ref body from the referenced schema in cURL and REST client output", () => {
    const { imported, curl, rest } = bodiesFor(
      buildModel(jsonBody({ $ref: "#/components/schemas/CreateOrder" }), orderSchemas),
    );

    expect(imported).toEqual(expectedOrder);
    expect(curl).toContain('"sku": "KB-01"');
    expect(rest).toContain('"sku": "KB-01"');
  });

  test("prefers an explicit example over a generated one", () => {
    const { imported } = bodiesFor(buildModel(
      jsonBody({ $ref: "#/components/schemas/CreateOrder" }, { example: { sku: "MINE" } }),
      orderSchemas,
    ));

    expect(imported).toEqual({ sku: "MINE" });
  });

  test("follows a requestBody that is itself a $ref", () => {
    const model = buildModel(
      { $ref: "#/components/requestBodies/NewOrder" },
      { ...orderSchemas, requestBodies: { NewOrder: jsonBody({ $ref: "#/components/schemas/CreateOrder" }) } },
    );

    expect(model.operations[0].requestBody[0].schemaRefs).toContain("CreateOrder");
    expect(bodiesFor(model).imported).toEqual(expectedOrder);
  });

  test("handles arrays of refs and allOf composition", () => {
    const { imported } = bodiesFor(buildModel(
      jsonBody({
        type: "array",
        items: {
          allOf: [
            { $ref: "#/components/schemas/Address" },
            { type: "object", properties: { zip: { type: "string" } } },
          ],
        },
      }),
      orderSchemas,
    ));

    expect(imported).toEqual([{ city: "London", zip: "string" }]);
  });

  test("stops at self-referencing schemas", () => {
    const { imported } = bodiesFor(buildModel(
      jsonBody({ $ref: "#/components/schemas/Node" }),
      { schemas: { Node: { type: "object", properties: { child: { $ref: "#/components/schemas/Node" } } } } },
    ));

    expect(imported).toEqual({ child: "<recursive Node>" });
  });

  test("lists form fields from a referenced schema", () => {
    const model = buildModel(
      { content: { "application/x-www-form-urlencoded": { schema: { $ref: "#/components/schemas/Address" } } } },
      orderSchemas,
    );

    expect(buildCurlCommand(model.operations[0], model.servers[0])).toContain("--data 'city=<city>'");
    expect(buildCurlRequestImport(model.operations[0], model.servers[0]).body).toBe("city=<city>");
  });
});
