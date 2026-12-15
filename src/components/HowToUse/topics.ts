import {
  CONFIG_AFTER,
  CONFIG_BEFORE,
  CUSTOMERS_CSV,
  JSON_SAMPLE,
  LOG_SAMPLE,
  OPENAPI_SAMPLE,
  ORDERS_CSV,
  PIPELINE_SAMPLE,
} from "./samples";

const VIDEO_BASE_URL = "https://scratchtabs.b-cdn.net/video";

export interface HowToVideo {
  src: string;
  poster: string;
  /** Describes the clip for screen readers */
  label: string;
}

export interface SampleTab {
  title: string;
  content: string;
}

export interface HowToTopic {
  id: string;
  /** Short name for the topic list */
  navLabel: string;
  title: string;
  intro: string;
  /** Numbered steps. `**text**` marks the name of something on screen. */
  steps?: string[];
  tip?: string;
  video?: HowToVideo;
  /** Opened in order by "Try it", so the last one ends up active */
  sampleTabs?: SampleTab[];
  /** Topics that show a purpose-built panel instead of steps */
  panel?: "screen-map" | "shortcuts";
}

/** Videos and posters are hosted on the CDN as `<name>.mp4` and `<name>-poster.jpg` */
const video = (name: string, label: string): HowToVideo => ({
  src: `${VIDEO_BASE_URL}/${name}.mp4`,
  poster: `${VIDEO_BASE_URL}/${name}-poster.jpg`,
  label,
});

export const HOW_TO_TOPICS: HowToTopic[] = [
  {
    id: "start",
    navLabel: "Start here",
    title: "Paste anything",
    intro:
      "Scratch Tabs works out what you pasted and gives you the right view for it. Everything is saved in your browser as you go.",
    video: video("hero", "Pasting JSON, CSV, SVG and Python, each opening in the right view"),
    steps: [
      "Copy some text, then click **Import from Paste** (the clipboard icon, top right). You can also drop a file anywhere.",
      "Check the format name in the bar at the bottom. If the guess is wrong, click it to pick another.",
      "If **Smart View** appears next to it, click it to see your data as a tree, table or preview. **Text View** takes you back.",
    ],
    sampleTabs: [{ title: "response.json", content: JSON_SAMPLE }],
  },
  {
    id: "screen",
    navLabel: "Find your way around",
    title: "Find your way around",
    intro: "Where everything lives on the screen, and what it is for.",
    panel: "screen-map",
  },
  {
    id: "json",
    navLabel: "Explore JSON",
    title: "Explore and query JSON",
    intro: "Find a value in a large response, pull out just what you need, or turn it into code.",
    video: video("json", "Exploring JSON as a tree, querying it and generating TypeScript types"),
    steps: [
      "Paste your JSON and click **Smart View** at the bottom.",
      "Open items in the tree on the left. Click a field to jump to it in the text.",
      "Click **Query** to filter the data with a JMESPath expression. Results appear beside your JSON.",
      "Use **Generate** for types and schemas, and **Convert** for other formats.",
    ],
    sampleTabs: [{ title: "response.json", content: JSON_SAMPLE }],
  },
  {
    id: "csv",
    navLabel: "Work with CSV",
    title: "Join, sort and filter CSV",
    intro: "Use a spreadsheet view without leaving your browser. Your changes carry back to the raw text.",
    video: video("csv", "Joining names and plans from one CSV file onto another, then filtering the result"),
    steps: [
      "Open both files as tabs, then click **Smart View** on the one you want to add to.",
      "Click **Add columns**, choose the other tab, tick the columns you want and confirm.",
      "Use the icons in each column header to sort and filter.",
      "Click **Text View** to copy the updated CSV.",
    ],
    sampleTabs: [
      { title: "customers.csv", content: CUSTOMERS_CSV },
      { title: "orders.csv", content: ORDERS_CSV },
    ],
  },
  {
    id: "logs",
    navLabel: "Search logs",
    title: "Find the problem in your logs",
    intro: "Turn JSON logs into a table and follow one request through the noise.",
    video: video("logs", "Finding why a checkout request failed in JSON logs"),
    steps: [
      "Paste logs that have one JSON object per line, then click **Smart View**.",
      "Click the **Levels** to show or hide errors, warnings and so on.",
      "Type a request ID or any text in the search box.",
      "Click **Export** to keep only the lines you need.",
    ],
    tip: "Using the sample? Search for req_8042 to see why it failed.",
    sampleTabs: [{ title: "checkout.log", content: LOG_SAMPLE }],
  },
  {
    id: "openapi",
    navLabel: "Browse an API spec",
    title: "Browse an API spec",
    intro: "Read an OpenAPI file like documentation and send a request from it.",
    video: video("openapi", "Browsing an OpenAPI spec and opening a request in the REST client"),
    steps: [
      "Paste an OpenAPI spec in YAML or JSON, then click **Smart View**.",
      "Click an endpoint to see what it expects and returns.",
      "Copy the request as **cURL**, or click **Open in REST Client** to send it.",
    ],
    sampleTabs: [{ title: "openapi.yaml", content: OPENAPI_SAMPLE }],
  },
  {
    id: "pipeline",
    navLabel: "Clean up data",
    title: "Clean up data with a pipeline",
    intro: "Chain steps such as extract, convert, filter and sort. Save the chain and use it again on the next file.",
    video: video(
      "pipeline",
      "Building a pipeline that turns a messy log into a table of failed payments, then running it on the next log",
    ),
    steps: [
      "Right-click the tab and choose **Transformation Pipeline**.",
      "Search for a step and click it to add it. The output updates as you build.",
      "Click **Save** to keep the pipeline, then **Apply Changes** to update your tab.",
      "Next time, right-click in the editor, choose **Quick Transform** and pick your saved pipeline.",
    ],
    tip: "Using the sample? Add Extract JSON with Mode set to all, then JSON to CSV.",
    sampleTabs: [{ title: "payments.log", content: PIPELINE_SAMPLE }],
  },
  {
    id: "compare",
    navLabel: "Compare two texts",
    title: "Compare two texts",
    intro: "See exactly what changed between two tabs, or between a tab and your clipboard.",
    video: video("compare", "Comparing two config files, then checking a copied fix against the clipboard"),
    steps: [
      "Open the first text in a tab, then the second one in another.",
      "Right-click the second tab and choose **Compare with Previous Tab**.",
      "To check something you just copied, choose **Compare with Clipboard** instead.",
    ],
    sampleTabs: [
      { title: "config-before", content: CONFIG_BEFORE },
      { title: "config-after", content: CONFIG_AFTER },
    ],
  },
  {
    id: "tools",
    navLabel: "Use the dev tools",
    title: "Find and open a dev tool",
    intro: "There are 35+ built-in tools, including a JWT decoder, regex tester, REST client and Base64 converter.",
    video: video("tools", "Finding the JWT tool by name, then turning a link in a tab into a QR code"),
    steps: [
      "Click **Developer Tool** (the blocks icon, top right).",
      "Type what you want to do, such as \"decode\" or \"password\".",
      "Click a tool. It opens in its own tab and keeps its state like any other tab.",
    ],
    tip: "Already have the text in a tab? Right-click the tab and use Open in... to send it straight to a tool.",
  },
  {
    id: "organise",
    navLabel: "Organise your tabs",
    title: "Organise your tabs",
    intro: "Keep projects apart, work side by side and find anything again.",
    steps: [
      "Open the sidebar on the left and click **New Workspace** to group tabs by project. Drag tabs between workspaces.",
      "Right-click a tab and choose **Split Right** to see two tabs side by side.",
      "Right-click a tab and open **Organize** to pin or rename it.",
      "Click the search icon in the bottom bar to search inside your tabs.",
    ],
  },
  {
    id: "share",
    navLabel: "Share and back up",
    title: "Share and back up your work",
    intro: "Your work is stored only in this browser. Export anything you can't afford to lose.",
    steps: [
      "To share a text tab, right-click it and choose **Share**. The content travels inside the link and is never sent to our servers.",
      "To save a tab as a file, right-click it and choose **Download**.",
      "To back up or move whole workspaces, open the sidebar and click the **Export** icon at the bottom. Use **Import** to bring them back.",
    ],
    tip: "Anyone with a share link can read what is in it, so don't share secrets that way.",
  },
  {
    id: "canvas",
    navLabel: "Canvas and Scratchpad",
    title: "Canvas and Scratchpad",
    intro: "Two places for things that don't fit in a tab.",
    steps: [
      "**Canvas** (the layers icon, top right) is a board for laying out text, code, images and links together.",
      "To add a tab to a canvas, right-click it and choose **Send tab to Canvas...**.",
      "**Global Scratchpad** (the notebook icon, top right) holds quick notes and snippets you can reach from any workspace. Type or paste, then press Enter to save.",
    ],
  },
  {
    id: "shortcuts",
    navLabel: "Keyboard shortcuts",
    title: "Keyboard shortcuts",
    intro: "The ones worth remembering.",
    panel: "shortcuts",
  },
];
