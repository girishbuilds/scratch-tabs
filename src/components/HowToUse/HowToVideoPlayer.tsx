import React, { useState } from "react";
import { HowToVideo } from "./topics";

const prefersReducedMotion = (): boolean =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Plays a hosted clip, or explains itself when the clip can't load (e.g. offline). */
export const HowToVideoPlayer: React.FC<{ video: HowToVideo }> = ({ video }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <p
        role="status"
        className="rounded border border-base bg-element px-4 py-3 text-sm text-secondary"
      >
        The video needs an internet connection. The steps below cover the same thing.
      </p>
    );
  }

  return (
    <video
      data-testid="how-to-video"
      className="aspect-video w-full rounded border border-base bg-black"
      src={video.src}
      poster={video.poster}
      aria-label={video.label}
      autoPlay={!prefersReducedMotion()}
      muted
      loop
      playsInline
      controls
      onError={() => setFailed(true)}
    />
  );
};
