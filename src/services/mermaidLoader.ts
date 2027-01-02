import mermaidUrl from "mermaid/dist/mermaid.min.js?url";

export interface MermaidInstance {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, code: string) => Promise<{ svg: string }>;
}

declare global {
  interface Window {
    mermaid?: MermaidInstance;
  }
}

let pendingLoad: Promise<MermaidInstance> | null = null;

const injectScript = (): Promise<MermaidInstance> =>
  new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      script.remove();
      reject(
        new Error(
          "The diagram library could not be loaded. Check your connection and try again.",
        ),
      );
    };
    script.src = mermaidUrl;
    script.onload = () => (window.mermaid ? resolve(window.mermaid) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });

/**
 * Loads the Mermaid that ships with the app, the first time a diagram is shown.
 * It is a script tag rather than an import() so that a failed load can be
 * retried: some browsers remember a failed import until the page reloads.
 */
export const loadMermaid = (): Promise<MermaidInstance> => {
  if (window.mermaid) return Promise.resolve(window.mermaid);

  pendingLoad ??= injectScript().finally(() => {
    pendingLoad = null;
  });
  return pendingLoad;
};
