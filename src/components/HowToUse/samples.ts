/** Sample data opened by the "Try it" buttons. All of it is made up. */

export const JSON_SAMPLE = JSON.stringify(
  {
    requestId: "req_8042",
    status: "ok",
    customer: { id: "cus_19", name: "Ada Park", plan: "team", verified: true },
    orders: [
      { id: "ord_1001", total: 129.5, currency: "GBP", status: "shipped" },
      { id: "ord_1002", total: 42, currency: "GBP", status: "pending" },
      { id: "ord_1003", total: 310, currency: "EUR", status: "refunded" },
    ],
    meta: { page: 1, hasMore: false },
  },
  null,
  2,
);

export const CUSTOMERS_CSV = `customer_id,name,plan
C01,Ada Park,team
C02,Ben Ortiz,free
C03,Chen Wei,team
C04,Dana Novak,pro
`;

export const ORDERS_CSV = `customer_id,total,status
C01,129.50,shipped
C02,42.00,pending
C03,310.00,shipped
C04,88.20,pending
C01,215.75,pending
C03,540.00,pending
`;

const LOG_EVENTS: [level: string, requestId: string, service: string, message: string][] = [
  ["info", "req_8040", "checkout", "Request completed"],
  ["info", "req_8041", "payments", "Request completed"],
  ["error", "req_8042", "payments", "Payment provider timed out"],
  ["info", "req_8043", "checkout", "Request completed"],
  ["error", "req_8042", "checkout", "Retry limit reached"],
  ["warn", "req_8044", "payments", "Slow response from provider"],
  ["info", "req_8045", "checkout", "Request completed"],
  ["error", "req_8042", "checkout", "Checkout returned 502"],
];

export const LOG_SAMPLE = LOG_EVENTS.map(([level, requestId, service, message], index) =>
  JSON.stringify({
    timestamp: `2026-12-10T10:42:0${index}.000Z`,
    level,
    requestId,
    service,
    message,
  }),
).join("\n");

export const OPENAPI_SAMPLE = `openapi: 3.1.0
info:
  title: Acme Orders API
  version: 2.4.0
  description: Create and track customer orders.
servers:
  - url: https://api.acme.test/v1
paths:
  /orders:
    get:
      tags: [Orders]
      summary: List orders
      parameters:
        - name: status
          in: query
          schema: { type: string, enum: [pending, shipped, refunded] }
      responses:
        "200": { description: A page of orders }
    post:
      tags: [Orders]
      summary: Create order
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/CreateOrder" }
      responses:
        "201": { description: Created }
components:
  schemas:
    CreateOrder:
      type: object
      required: [sku, quantity]
      properties:
        sku: { type: string, example: KB-01 }
        quantity: { type: integer, example: 2 }
`;

export const PIPELINE_SAMPLE = `2026-12-14T10:02:00Z DEBUG gateway handshake ok in 31ms
2026-12-14T10:02:02Z INFO  payment {"order":"ord_1001","customer":"Ada Park","status":"paid","total":129.5} worker=1
2026-12-14T10:02:07Z DEBUG gateway handshake ok in 35ms
2026-12-14T10:02:09Z ERROR payment {"order":"ord_1002","customer":"Ben Ortiz","status":"failed","total":42,"reason":"card_declined"} worker=2
2026-12-14T10:02:14Z DEBUG gateway handshake ok in 39ms
2026-12-14T10:02:16Z ERROR payment {"order":"ord_1003","customer":"Chen Wei","status":"failed","total":310,"reason":"expired_card"} worker=3
`;

export const CONFIG_BEFORE = `service: checkout
replicas: 2
timeout_seconds: 10
retries: 3
log_level: debug
`;

export const CONFIG_AFTER = `service: checkout
replicas: 4
timeout_seconds: 30
retries: 3
log_level: info
`;
