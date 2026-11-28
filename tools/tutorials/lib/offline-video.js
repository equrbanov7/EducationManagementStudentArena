// Offline files share one greeting. Chapter offsets always belong to the full role recording.
function offlineVideo(element, media, welcome, finished) {
  let current = null;
  let captionURL = "";
  function clear() {
    element.pause();
    element.onloadedmetadata = null;
    element.onended = null;
    element.onerror = null;
    element.replaceChildren();
    if (captionURL) URL.revokeObjectURL(captionURL);
    captionURL = "";
    current = null;
  }
  function show(clip, seconds, autoplay, ended) {
    if (current !== clip) {
      clear();
      current = clip;
      const track = document.createElement("track");
      track.kind = "captions";
      track.srclang = "az";
      track.label = "Azərbaycanca";
      track.default = true;
      captionURL = URL.createObjectURL(new Blob([clip.vtt], {type: "text/vtt"}));
      track.src = captionURL;
      element.append(track);
      element.src = clip.path || clip.src;
    }
    element.onended = ended || null;
    element.onerror = clip === welcome ? () => show(media, 0, autoplay || !element.paused, finished) : null;
    const seek = () => {element.currentTime = seconds;};
    element.onloadedmetadata = seconds ? seek : null;
    if (element.readyState) seek();
    if (autoplay) element.play().catch(() => {});
  }
  return {
    begin(autoplay) {
      if (welcome) show(welcome, 0, autoplay, () => show(media, 0, true, finished));
      else show(media, 0, autoplay, finished);
    },
    chapter(seconds, autoplay = true) {
      show(media, seconds, autoplay, finished);
    },
    close() {
      clear();
      element.removeAttribute("src");
      element.load();
    }
  };
}
