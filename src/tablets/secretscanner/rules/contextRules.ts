import { SecretRule } from "../types";

// The lookaheads leave out "author", "authority" and "tokenizer"
const SECRET_NAME_SOURCE =
  "secret|token(?!iz)|password|passwd|pwd|pass|private[_\\-]?key|api[_\\-]?key|client[_\\-]?secret|access[_\\-]?key|connection[_\\-]?string|auth(?!or(?!iz))";
const SECRET_ASSIGNMENT_NAME_SOURCE = `[A-Za-z0-9_.\\-]*(?:${SECRET_NAME_SOURCE})[A-Za-z0-9_.\\-]*`;
const PASSWORD_NAME_SOURCE = "[A-Za-z0-9_.\\-]*(?:password|passwd|passphrase|pwd)";

/** The quote that closes a JSON key, escaped when the JSON is inside a string */
const KEY_END_SOURCE = `(?:\\\\*["'])?`;

/** A value in quotes, in escaped quotes, or bare. Escaped characters are part of it. */
function valueSource(quotedLength: string, bareSource: string): string {
  return [
    `"((?:\\\\.|[^"\\\\\\r\\n])${quotedLength})"`,
    `'((?:\\\\.|[^'\\\\\\r\\n])${quotedLength})'`,
    `\\\\+"([^"\\\\\\r\\n]${quotedLength})\\\\+"`,
    bareSource,
  ].join("|");
}

/** A bare character, or a quote between two letters as in abc'def */
const BARE_CHARACTER = `(?:[^\\s"'\\\\]|\\\\(?!["'])|(?<=\\w)["'](?=\\w))`;

export const contextRules: SecretRule[] = [
  {
    id: "secret-assignment",
    name: "Secret-like assignment",
    provider: "Generic",
    severity: "high",
    confidence: "medium",
    reason: "secret-name-context",
    regex: new RegExp(
      `\\b${SECRET_ASSIGNMENT_NAME_SOURCE}\\b${KEY_END_SOURCE}\\s*[:=]\\s*(?:${valueSource("{8,4000}", `(${BARE_CHARACTER}{8,4000})`)})`,
      "gi",
    ),
    secretGroup: 1,
    explanation: "Secret-like variable name is assigned a long opaque value.",
  },
  {
    id: "short-password-assignment",
    name: "Short password",
    provider: "Generic",
    severity: "high",
    confidence: "low",
    reason: "secret-name-context",
    // A bare value must end the line or the item, so prose and code types do not match
    regex: new RegExp(
      `\\b${PASSWORD_NAME_SOURCE}\\b${KEY_END_SOURCE}[ \\t]*[:=][ \\t]*(?:${valueSource("{4,7}", `(?!(?:true|false|null|none|undefined|string|number|boolean|any|unknown)\\b)([^\\s"'\\\\,;{}()\\[\\]]{4,7})(?=[ \\t]*(?:$|[\\r\\n,;}&]))`)})`,
      "gi",
    ),
    secretGroup: 1,
    explanation: "A password name is assigned a short value.",
  },
  {
    id: "password-element",
    name: "Password in XML",
    provider: "Generic",
    severity: "high",
    confidence: "medium",
    reason: "secret-name-context",
    regex: /<(?:[\w.-]+:)?[\w.-]*(?:password|passwd|pwd|secret|api_?key|access_?key)(?:\s[^<>]*)?>([^<>\r\n]{4,4000})<\//gi,
    secretGroup: 1,
    explanation: "An XML element with a secret-like name contains a value.",
  },
  {
    id: "command-line-password",
    name: "Password on a command line",
    provider: "Generic",
    severity: "high",
    confidence: "medium",
    reason: "secret-name-context",
    regex: /(?:^|\s)--(?:[a-z]+-)*(?:password|passwd|pass|secret|token|api-key)[ \t]+(?:"([^"\r\n]{4,500})"|'([^'\r\n]{4,500})'|([^\s"'-][^\s"']{3,499}))/gim,
    secretGroup: 1,
    explanation: "A command receives a secret as an option.",
  },
  {
    id: "curl-user-password",
    name: "cURL user password",
    provider: "HTTP",
    severity: "high",
    confidence: "high",
    reason: "secret-name-context",
    regex: /\bcurl\b[^\r\n]*?\s(?:-u|--user)[ \t]*["']?[^\s:"']+:([^\s"']{1,500})/gi,
    secretGroup: 1,
    explanation: "A cURL command contains a username and password.",
  },
  {
    id: "bearer-header",
    name: "Bearer token",
    provider: "HTTP",
    severity: "high",
    confidence: "medium",
    reason: "secret-name-context",
    regex: /\bAuthorization["']?\s*[:=]\s*["']?(?:Bearer|Token)\s+([A-Za-z0-9._~+/=-]{8,4000})/gi,
    secretGroup: 1,
    explanation: "Authorization header contains a bearer token.",
  },
  {
    id: "azure-storage-key",
    name: "Azure storage key",
    provider: "Azure",
    severity: "critical",
    confidence: "high",
    reason: "secret-name-context",
    regex: /\b(?:AccountKey|SharedAccessKey)\s*=\s*([A-Za-z0-9+/=]{40,200})\b/g,
    secretGroup: 1,
    explanation: "Azure connection string contains an account key.",
  },
  {
    id: "kubernetes-secret-value",
    name: "Kubernetes secret value",
    provider: "Kubernetes",
    severity: "high",
    confidence: "medium",
    reason: "secret-name-context",
    regex: /\b(?:data|stringData):[\s\S]{0,400}?\n\s+[A-Za-z0-9_.\-]+:\s*["']?([A-Za-z0-9+/=]{20,500})["']?/g,
    secretGroup: 1,
    explanation: "Kubernetes Secret manifest contains a long encoded value.",
  },
];
