/**
 * Reads one cURL command into a plain description of the request it sends.
 *
 * parser.ts keeps the text editable for the smart view and leaves most options
 * uninterpreted. This applies curl's own rules instead: shell quoting, joined
 * short options (-XPOST), repeated -d, and the method implied by the body.
 */

import { parseExact } from "../../../services/pipeline/exactJson";

export interface CurlRequestSummary {
  method: string;
  url: string;
  /** curl sends the same request to every URL it is given */
  otherUrls?: string[];
  query?: Record<string, string | string[]>;
  headers?: Record<string, string | string[]>;
  auth?: { username: string; password: string };
  cookies?: string;
  /** Parsed when the body is JSON (write it with stringifyExact), otherwise the raw text */
  body?: unknown;
  form?: string[];
  options?: string[];
}

const ANSI_ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", "0": "\0" };

/** Split a command the way a POSIX shell would, without expanding variables. */
export function splitShellWords(command: string): string[] {
  const words: string[] = [];
  let word: string | null = null;
  let i = 0;

  while (i < command.length) {
    const ch = command[i];
    if (ch === "\\") {
      const newline = command.slice(i + 1).match(/^\r?\n/);
      if (newline) i += 1 + newline[0].length;
      else {
        word = (word ?? "") + (command[i + 1] ?? "");
        i += 2;
      }
    } else if (ch === "'" || ch === '"' || (ch === "$" && command[i + 1] === "'")) {
      const ansi = ch === "$";
      const quote = ansi ? "'" : ch;
      i += ansi ? 2 : 1;
      word ??= "";
      for (; ; i++) {
        if (i >= command.length) throw new Error(`Unclosed ${quote} in the cURL command`);
        if (command[i] === quote) break;
        if (command[i] === "\\" && ansi) {
          const unicode = command.slice(i).match(/^\\(?:u([0-9a-f]{4})|x([0-9a-f]{2}))/i);
          if (unicode) {
            word += String.fromCharCode(parseInt(unicode[1] ?? unicode[2], 16));
            i += unicode[0].length - 1;
          } else {
            i++;
            word += ANSI_ESCAPES[command[i]] ?? command[i];
          }
        } else if (command[i] === "\\" && quote === '"' && /["\\$`\n]/.test(command[i + 1] ?? "")) {
          i++;
          if (command[i] !== "\n") word += command[i];
        } else {
          word += command[i];
        }
      }
      i++;
    } else if (/\s/.test(ch)) {
      if (word !== null) words.push(word);
      word = null;
      i++;
    } else {
      word = (word ?? "") + ch;
      i++;
    }
  }
  if (word !== null) words.push(word);
  return words;
}

/** Short options that take a value, and the long name of each */
const SHORT_WITH_VALUE: Record<string, string> = {
  A: "user-agent", b: "cookie", c: "cookie-jar", C: "continue-at", d: "data", D: "dump-header",
  e: "referer", E: "cert", F: "form", H: "header", K: "config", m: "max-time", o: "output",
  P: "ftp-port", Q: "quote", r: "range", t: "telnet-option", T: "upload-file", u: "user",
  U: "proxy-user", w: "write-out", x: "proxy", X: "request", y: "speed-time", Y: "speed-limit",
  z: "time-cond",
};
const SHORT_FLAGS: Record<string, string> = { G: "get", I: "head" };
/** From `curl --help all`. An option missing here would leave its value to be read as the URL. */
const LONG_WITH_VALUE = new Set([
  ...Object.values(SHORT_WITH_VALUE),
  ...`abstract-unix-socket alt-svc aws-sigv4 cacert capath cert-type ciphers connect-timeout connect-to
  create-file-mode crlfile curves data-ascii data-binary data-raw data-urlencode delegation dns-interface
  dns-ipv4-addr dns-ipv6-addr dns-servers doh-url ech egd-file engine etag-compare etag-save expect100-timeout
  form-string ftp-account ftp-alternative-to-user ftp-method ftp-ssl-ccc-mode happy-eyeballs-timeout-ms
  haproxy-clientip hostpubmd5 hostpubsha256 hsts interface ip-tos ipfs-gateway json keepalive-cnt keepalive-time
  key key-type krb libcurl limit-rate local-port login-options mail-auth mail-from mail-rcpt max-filesize
  max-redirs netrc-file noproxy oauth2-bearer output-dir parallel-max pass pinnedpubkey preproxy proto
  proto-default proto-redir proxy-cacert proxy-capath proxy-cert proxy-cert-type proxy-ciphers proxy-crlfile
  proxy-header proxy-key proxy-key-type proxy-pass proxy-pinnedpubkey proxy-service-name proxy-tls13-ciphers
  proxy-tlsauthtype proxy-tlspassword proxy-tlsuser proxy1.0 pubkey random-file rate request-target resolve
  retry retry-delay retry-max-time sasl-authzid service-name socks4 socks4a socks5 socks5-gssapi-service
  socks5-hostname stderr tftp-blksize tls-max tls13-ciphers tlsauthtype tlspassword tlsuser trace trace-ascii
  trace-config unix-socket url url-query variable vlan-priority`.split(/\s+/),
]);

function readOptions(words: string[]): { name: string; value?: string; source: string }[] {
  const options: { name: string; value?: string; source: string }[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const takeNext = () => {
      if (i + 1 >= words.length) throw new Error(`Option ${word} needs a value`);
      return words[++i];
    };

    if (word.startsWith("--")) {
      const name = word.slice(2);
      const value = LONG_WITH_VALUE.has(name) ? takeNext() : undefined;
      options.push({ name, value, source: value === undefined ? word : `${word} ${value}` });
    } else if (word.startsWith("-") && word.length > 1) {
      // Short options can be joined: -sSL, -XPOST, -sXPOST
      for (let j = 1; j < word.length; j++) {
        const letter = word[j];
        const name = SHORT_WITH_VALUE[letter];
        if (name) {
          const value = word.slice(j + 1) || takeNext();
          options.push({ name, value, source: `-${letter} ${value}` });
          break;
        }
        options.push({ name: SHORT_FLAGS[letter] ?? letter, source: `-${letter}` });
      }
    } else {
      options.push({ name: "url", value: word, source: word });
    }
  }
  return options;
}

/** Encode like curl, which is stricter than encodeURIComponent and writes spaces as + */
function encodeFormValue(value: string): string {
  return encodeURIComponent(value)
    .replace(/%20/g, "+")
    .replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

function urlEncodeData(value: string): string {
  const separator = value.indexOf("=");
  if (separator === -1) return encodeFormValue(value);
  const name = value.slice(0, separator);
  return `${name ? `${name}=` : ""}${encodeFormValue(value.slice(separator + 1))}`;
}

/** Collect repeated names into arrays */
function collect(pairs: [string, string][]): Record<string, string | string[]> {
  const result = new Map<string, string | string[]>();
  for (const [name, value] of pairs) {
    const current = result.get(name);
    result.set(name, current === undefined ? value : [current, value].flat());
  }
  return Object.fromEntries(result);
}

export function parseCurlRequest(command: string): CurlRequestSummary {
  const words = splitShellWords(command.trim().replace(/^\$\s+/, ""));
  if (words[0] !== "curl") throw new Error("Input is not a cURL command");

  let method: string | undefined;
  let url = "";
  let useGet = false;
  let isHead = false;
  let isJson = false;
  let auth: CurlRequestSummary["auth"];
  let isUpload = false;
  const cookies: string[] = [];
  const otherUrls: string[] = [];
  const removed = new Set<string>();
  /** Headers set by options, which a -H of the same name replaces */
  const optionHeaders: [string, string][] = [];
  const headers: [string, string][] = [];
  const data: string[] = [];
  const form: string[] = [];
  const options: string[] = [];

  for (const { name, value = "", source } of readOptions(words.slice(1))) {
    switch (name) {
      case "url":
        if (url) otherUrls.push(value);
        else url = value;
        break;
      case "request": method = value.toUpperCase(); break;
      case "get": useGet = true; break;
      case "head": isHead = true; break;
      case "header": {
        const colon = value.indexOf(":");
        const text = value.slice(colon + 1).trim();
        if (colon > 0 && text) headers.push([value.slice(0, colon).trim(), text]);
        // "Name:" removes a header, and "Name;" sends it empty
        else if (colon > 0) removed.add(value.slice(0, colon).trim().toLowerCase());
        else if (value.trim().endsWith(";")) headers.push([value.trim().slice(0, -1), ""]);
        break;
      }
      case "user-agent": optionHeaders.push(["User-Agent", value]); break;
      case "referer": optionHeaders.push(["Referer", value]); break;
      case "oauth2-bearer": optionHeaders.push(["Authorization", `Bearer ${value}`]); break;
      case "cookie":
        // Without "=" it names a file to read cookies from
        if (value.includes("=")) cookies.push(value);
        else options.push(source);
        break;
      case "upload-file": isUpload = true; options.push(source); break;
      case "user": {
        const colon = value.indexOf(":");
        auth = colon === -1
          ? { username: value, password: "" }
          : { username: value.slice(0, colon), password: value.slice(colon + 1) };
        break;
      }
      case "json": isJson = true; data.push(value); break;
      case "data": case "data-raw": case "data-binary": case "data-ascii": data.push(value); break;
      case "data-urlencode": data.push(urlEncodeData(value)); break;
      case "form": case "form-string": form.push(value); break;
      default: options.push(source);
    }
  }
  if (!url) throw new Error("The cURL command has no URL");

  const hasHeader = (name: string) => removed.has(name) || headers.some(([key]) => key.toLowerCase() === name);
  headers.push(...optionHeaders.filter(([name]) => !hasHeader(name.toLowerCase())));
  if (isJson) {
    if (!hasHeader("content-type")) headers.push(["Content-Type", "application/json"]);
    if (!hasHeader("accept")) headers.push(["Accept", "application/json"]);
  } else if (data.length > 0 && !useGet && !hasHeader("content-type")) {
    headers.push(["Content-Type", "application/x-www-form-urlencoded"]);
  }

  // curl joins repeated -d with "&", and repeated --json without a separator
  let body: string | undefined = data.length > 0 ? data.join(isJson ? "" : "&") : undefined;
  if (useGet && body !== undefined) {
    url += (url.includes("?") ? "&" : "?") + body;
    body = undefined;
  }

  let parsedBody: unknown = body;
  if (body !== undefined && /^\s*[[{]/.test(body)) {
    try {
      parsedBody = parseExact(body);
    } catch {
      // Not JSON after all: keep the text
    }
  }

  const search = url.split("#")[0].split("?").slice(1).join("?");
  return {
    method: method ?? (isHead ? "HEAD" : isUpload ? "PUT" : body !== undefined || form.length > 0 ? "POST" : "GET"),
    url,
    ...(otherUrls.length > 0 && { otherUrls }),
    ...(search && { query: collect([...new URLSearchParams(search)]) }),
    ...(headers.length > 0 && { headers: collect(headers) }),
    ...(auth && { auth }),
    ...(cookies.length > 0 && { cookies: cookies.join(";") }),
    ...(parsedBody !== undefined && { body: parsedBody }),
    ...(form.length > 0 && { form }),
    ...(options.length > 0 && { options }),
  };
}
