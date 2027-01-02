import React from "react";
import { BaseFormatDetector } from "../baseDetector";
import { formatRegistry } from "../registry";
import { DetectionResult, FormatModule, StatusBarItem } from "../types";
import { smartViewRegistry, SmartView } from "../../views/registry";
import { FileCode } from "../../components/Icons";
import { SmartViewButtons } from "../../components/StatusBar/SmartViewButtons";
import { StatusItemProps } from "../../components/StatusBar/types";
import { XmlSmartView } from "./views/XmlSmartView";
import { formatXml } from "./utils/xmlFormatter";

/**
 * XML language detector
 */
export class XmlFormatDetector extends BaseFormatDetector implements FormatModule
{
  id = "xml"; // Monaco's built-in ID for XML
  name = "XML";
  extensions = [
    "xml",
    "xsd",
    "rss",
    "atom",
    "plist",
    "xaml",
    "csproj",
    "vbproj",
    "fsproj",
    "xsl",
    "xslt",
    "wsdl",
    "config",
    "manifest",
    "pom",
    "jnlp",
    "kml",
    "gpx",
    "collada",
    "dae",
    "drawio", // Common diagramming format
  ];
  priority = 4; // XML is foundational; HTML might have higher priority for .htm/.html

  sampleContent(): string {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<!-- This is a sample XML document -->
<library name="My Awesome Library" location="Downtown Central">
    <book id="bk101" available="true">
        <author title="Mr.">Gambardella, Matthew</author>
        <title>XML Developer's Guide</title>
        <genre>Computer</genre>
        <price>44.95</price>
        <publish_date>2000-10-01</publish_date>
        <description>An in-depth look at creating applications with XML.</description>
        <borrower empty-value="" />
    </book>
    <book id="bk102" available="false">
        <author title="Dr.">Ralls, Kim</author>
        <title>Midnight Rain</title>
        <genre>Fantasy</genre>
        <price>5.95</price>
        <publish_date>2000-12-16</publish_date>
        <description>A former architect battles corporate zombies, 
        an evil sorceress, and her own childhood to become queen 
        of the world.</description>
        <borrower type="student">student001</borrower>
    </book>
    <journal issue="Spring 2024">
        <article page="10">
            <title>The Future of Quantum Computing</title>
            <author>Dr. Eva Quantum</author>
        </article>
    </journal>
    <special-element self-closing="true"/>
    <elementWithCData><![CDATA[ This <should> not be &parsed; as XML tags. ]]></elementWithCData>
</library>`;
  }

  /**
   * Detects if the given content matches XML patterns and returns a confidence score.
   */
  detect(content: string): DetectionResult {
    const trimmedContent = content.trim();
    if (!trimmedContent || trimmedContent.length < 7) {
      // e.g., "<a/>" or "<a></a>"
      return this.noMatch();
    }

    let confidenceScore = 0.0;
    let patternsMatched = 0;
    let strongSignalFound = false;

    // 1. XML Declaration or DOCTYPE (Very Strong Signals)
    if (/^\s*<\?xml\s+version\s*=/i.test(trimmedContent)) {
      confidenceScore += 0.7;
      patternsMatched++;
      strongSignalFound = true;
    }
    if (/^\s*<!DOCTYPE\s+\w+/i.test(trimmedContent)) {
      confidenceScore += 0.5; // Slightly less common than XML decl but still strong
      patternsMatched++;
      strongSignalFound = true;
    }

    // 2. Basic Tag Structure
    //    Count opening tags, closing tags, and self-closing tags.
    //    Regex for a simple opening tag: <tagname ...>
    //    Regex for a simple closing tag: </tagname>
    //    Regex for a self-closing tag: <tagname ... />
    const openingTagRegex =
      /<([a-zA-Z_][\w.-]*)(?:\s+[\w.-]+(?:=(?:"[^"]*"|'[^']*'|[^>\s]+))?)*\s*>/g;
    const closingTagRegex = /<\/([a-zA-Z_][\w.-]*)\s*>/g;
    const selfClosingTagRegex =
      /<([a-zA-Z_][\w.-]*)(?:\s+[\w.-]+(?:=(?:"[^"]*"|'[^']*'|[^>\s]+))?)*\s*\/>/g;

    const openingMatches = content.match(openingTagRegex);
    const closingMatches = content.match(closingTagRegex);
    const selfClosingMatches = content.match(selfClosingTagRegex);

    const numOpening = openingMatches ? openingMatches.length : 0;
    const numClosing = closingMatches ? closingMatches.length : 0;
    const numSelfClosing = selfClosingMatches ? selfClosingMatches.length : 0;
    const totalTags = numOpening + numClosing + numSelfClosing;

    if (totalTags > 0) {
      confidenceScore += 0.1; // Base for finding any tags
      patternsMatched++;
      if (totalTags >= 2) strongSignalFound = true; // At least one pair or two distinct tags

      // Bonus for balanced-ish tags (heuristic)
      if (
        numOpening > 0 &&
        numClosing > 0 &&
        Math.abs(numOpening - numClosing) <= numOpening * 0.5 + 1
      ) {
        confidenceScore += 0.15;
      } else if (numSelfClosing >= 2) {
        confidenceScore += 0.1;
      }
      confidenceScore += Math.min(totalTags, 20) * 0.01; // Small bonus for more tags
    }

    // 3. XML Comments <!-- ... -->
    if (/<!--[\s\S]*?-->/g.test(content)) {
      confidenceScore += 0.1;
      patternsMatched++;
    }

    // 4. CDATA Sections <![CDATA[...]]>
    if (/<!\[CDATA\[[\s\S]*?]]>/g.test(content)) {
      confidenceScore += 0.15;
      patternsMatched++;
      strongSignalFound = true;
    }

    // 5. Processing Instructions <?target ...?>
    if (
      /<\?[\w-]+[\s\S]*?\?>/g.test(content) &&
      !/<\?xml/i.test(content) /* exclude XML decl */
    ) {
      confidenceScore += 0.1;
      patternsMatched++;
    }

    // 6. Namespace declarations (xmlns:)
    if (/\sxmlns(?::\w+)?\s*=\s*["'][^"']+["']/g.test(content)) {
      confidenceScore += 0.2;
      patternsMatched++;
      strongSignalFound = true;
    }

    // 7. Anti-patterns (Reduce confidence if it looks more like other formats)
    //    Be careful as HTML is a form of XML. HTML detector should have higher priority or more specific anti-patterns.
    const antiPatterns = [
      {
        pattern: /\b(function|class|var|let|const|def|if|for|while)\s*[\({]/gi,
        weight: -0.3,
      }, // Common code keywords + block start
      { pattern: /=>|->/g, weight: -0.2 }, // Arrows not typical in XML data
      { pattern: /^package\s|System\.out\.println|#include/gi, weight: -0.5 }, // Java, C, etc.
      // If it has many lines *not* starting with < or whitespace then <, it's less likely XML
    ];

    // If no strong XML signals were found initially, apply anti-patterns more aggressively
    if (confidenceScore < 0.4) {
      for (const ap of antiPatterns) {
        if (ap.pattern.test(content)) {
          confidenceScore += ap.weight;
        }
      }
    }

    // 8. Final Adjustments and Clamping
    if (strongSignalFound && patternsMatched >= 2) {
      confidenceScore += 0.1;
    }
    if (
      trimmedContent.startsWith("<") &&
      trimmedContent.endsWith(">") &&
      totalTags >= 2
    ) {
      confidenceScore += 0.05; // General well-formedness check
    }

    confidenceScore = Math.min(1.0, Math.max(0.0, confidenceScore));

    const isMatch =
      (strongSignalFound && confidenceScore >= 0.4) ||
      (patternsMatched >= 2 && confidenceScore >= 0.5);

    return {
      match: isMatch,
      confidence: isMatch ? confidenceScore : 0.0,
      matchedDefinitive: isMatch && strongSignalFound,
    };
  }

  getFileExtension(): string {
    return "xml";
  }

  registerProvider(monaco: any): void {
    const languageId = this.id; // 'xml'

    // Monaco has excellent built-in support for 'xml'.
    if (
      !monaco.languages
        .getLanguages()
        .some((lang: any) => lang.id === languageId)
    ) {
      monaco.languages.register({ id: languageId });
    }

    monaco.languages.registerDocumentFormattingEditProvider(languageId, {
      provideDocumentFormattingEdits(model: any, options: any) {
        const content: string = model.getValue();
        // Re-serialising would drop an internal DTD and the entities it defines
        if (/<!DOCTYPE[^>]*\[/.test(content)) return [];

        try {
          const formatted = formatXml(content, { indentSize: options.tabSize });
          return [
            {
              range: model.getFullModelRange(),
              text: content.endsWith("\n") ? `${formatted}\n` : formatted,
            },
          ];
        } catch {
          return []; // Malformed XML is left as it is
        }
      },
    });
  }
}

export class XmlFormatModule extends XmlFormatDetector {
  getSmartViews(): SmartView[] {
    return [
      {
        id: "xml-smart-view",
        languageId: "xml",
        label: "XML Inspector",
        icon: FileCode,
        component: XmlSmartView,
        mode: "replaces",
        priority: 1,
      },
    ];
  }

  getStatusBarItems(): StatusBarItem[] {
    return [
      {
        id: "xml-smart-view-button",
        component: (props: StatusItemProps) =>
          React.createElement(SmartViewButtons, {
            language: this.id,
            tabId: props.activeTab?.id || "",
          }),
        priority: 20,
      },
    ];
  }
}

// Create and register the detector
const xmlDetector = new XmlFormatModule();
formatRegistry.register(xmlDetector);

xmlDetector.getSmartViews().forEach((view) => {
  smartViewRegistry.register(view);
});

// Export for backward compatibility (optional)
export const registerXmlProvider = (monaco: any) => {
  xmlDetector.registerProvider(monaco);
};
