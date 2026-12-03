import videosData from "../content/videos.json";

interface VideoItem {
  id: string;
  index: string;
  shortTitle: string;
  title: string;
  description: string;
  src: string;
  poster: string;
  posterAlt: string;
  duration: string;
  durationLabel: string;
  uploadDate: string;
  width: number;
  height: number;
  transcript: string[];
}

const videos = videosData as VideoItem[];

export const VideoGuidesSection = () => {
  return (
    <section id="docs" className="info-section docs" aria-labelledby="docs-title">
      <div className="section-heading">
        <span className="eyebrow">Documentation</span>
        <h2 id="docs-title">See each flow in 15 seconds</h2>
        <p>
          Silent, captioned walkthroughs of the three conversion paths. Every
          clip is rendered with Remotion from the same design system as the app.
        </p>
      </div>

      <div className="video-grid">
        {videos.map((video) => (
          <article className="video-card" key={video.id}>
            <div className="video-card__frame">
              <video
                controls
                playsInline
                preload="metadata"
                poster={video.poster}
                width={video.width}
                height={video.height}
                aria-labelledby={`video-title-${video.id}`}
                aria-describedby={`video-description-${video.id}`}
              >
                <source src={video.src} type="video/mp4" />
                Your browser doesn’t support embedded video.{" "}
                <a href={video.src}>Download the MP4</a>.
              </video>
            </div>

            <div className="video-card__body">
              <div className="video-card__topline">
                <span className="video-card__index">Flow {video.index}</span>
                <span className="video-card__short">{video.shortTitle}</span>
                <span className="video-card__duration">
                  {video.durationLabel} · silent
                </span>
              </div>
              <h3 id={`video-title-${video.id}`}>{video.title}</h3>
              <p id={`video-description-${video.id}`}>{video.description}</p>

              <details className="video-card__transcript">
                <summary>Transcript &amp; steps</summary>
                <ol>
                  {video.transcript.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </details>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};

export default VideoGuidesSection;
