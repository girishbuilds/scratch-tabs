import React, { useEffect, useRef, useState } from "react";
import { BaseModal } from "../Modals/BaseModal";
import { ArrowRight } from "../Icons";
import { useModalStore } from "../../stores/modalStore";
import { useRootStore } from "../../stores/rootStore";
import { FormattedText } from "./FormattedText";
import { HowToVideoPlayer } from "./HowToVideoPlayer";
import { ScreenMap } from "./ScreenMap";
import { ShortcutList } from "./ShortcutList";
import { HOW_TO_TOPICS, HowToTopic, SampleTab } from "./topics";

interface TopicContentProps {
  topic: HowToTopic;
  onTry: (tabs: SampleTab[]) => void;
}

const TopicContent: React.FC<TopicContentProps> = ({ topic, onTry }) => {
  const { title, intro, video, steps, tip, sampleTabs, panel } = topic;

  return (
    <article className="space-y-5">
      <header>
        <h3 className="text-lg font-semibold text-main">{title}</h3>
        <p className="mt-1 text-sm text-secondary">{intro}</p>
      </header>

      {video && <HowToVideoPlayer video={video} />}
      {panel === "screen-map" && <ScreenMap />}
      {panel === "shortcuts" && <ShortcutList />}

      {steps && (
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-secondary">
          {steps.map((step) => (
            <li key={step}>
              <FormattedText text={step} />
            </li>
          ))}
        </ol>
      )}

      {tip && (
        <p className="rounded border border-info/30 bg-info/10 px-3 py-2 text-sm text-secondary">{tip}</p>
      )}

      {sampleTabs && (
        <button
          type="button"
          data-testid="how-to-try-it"
          onClick={() => onTry(sampleTabs)}
          className="inline-flex items-center gap-2 rounded bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Try it with sample data
          <ArrowRight size={14} />
        </button>
      )}
    </article>
  );
};

const HowToUseDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [topicId, setTopicId] = useState(HOW_TO_TOPICS[0].id);
  const topic = HOW_TO_TOPICS.find(({ id }) => id === topicId) ?? HOW_TO_TOPICS[0];
  const contentRef = useRef<HTMLDivElement>(null);
  const currentTopicRef = useRef<HTMLButtonElement>(null);

  // Take focus from the editor so keys pressed here don't end up in a tab
  useEffect(() => {
    currentTopicRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const selectTopic = (id: string) => {
    setTopicId(id);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  };

  const openSamples = async (tabs: SampleTab[]) => {
    onClose();
    const { handleNewPopulatedTab } = useRootStore.getState();
    for (const tab of tabs) {
      await handleNewPopulatedTab(tab);
    }
  };

  return (
    <BaseModal title="How to use Scratch Tabs" onClose={onClose} maxWidthClass="max-w-5xl">
      <div className="flex h-[70vh] flex-col md:flex-row" data-testid="how-to-use-modal">
        <nav
          aria-label="Topics"
          className="custom-scrollbar flex flex-none gap-1 overflow-x-auto border-b border-base p-2 md:w-56 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:p-3"
        >
          {HOW_TO_TOPICS.map(({ id, navLabel }) => {
            const isCurrent = id === topic.id;
            return (
              <button
                key={id}
                ref={isCurrent ? currentTopicRef : undefined}
                type="button"
                data-testid={`how-to-topic-${id}`}
                aria-current={isCurrent ? "true" : undefined}
                onClick={() => selectTopic(id)}
                className={`flex-none whitespace-nowrap rounded px-3 py-2 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                  isCurrent
                    ? "bg-primary/15 font-medium text-main"
                    : "text-secondary hover:bg-element-hover hover:text-main"
                }`}
              >
                {navLabel}
              </button>
            );
          })}
        </nav>
        <div ref={contentRef} className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          {/* Keyed so the video and its error state start fresh for each topic */}
          <TopicContent key={topic.id} topic={topic} onTry={(tabs) => void openSamples(tabs)} />
        </div>
      </div>
    </BaseModal>
  );
};

export const HowToUseModal: React.FC = () => {
  const isOpen = useModalStore((state) => state.isHowToUseModalOpen);
  const onClose = useModalStore((state) => state.closeHowToUseModal);

  return isOpen ? <HowToUseDialog onClose={onClose} /> : null;
};
