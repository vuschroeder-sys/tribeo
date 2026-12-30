import { MIN_RATINGS } from "../data/api.ts";
import { count } from "../lists.ts";
import { useData } from "../store.tsx";
import { PageTitle } from "../ui.tsx";

const STAR = "M12 2.5l2.9 6.2 6.8.8-5 4.6 1.3 6.7L12 17.5l-6 3.3 1.3-6.7-5-4.6 6.8-.8z";

export function RatingScreen() {
  const { provider: { rating, likeCount } } = useData();
  return (
    <>
      <PageTitle>How Users see you</PageTitle>
      <p className="lead">Both numbers are public and help people decide whether to come.</p>
      <div className="public-numbers">
        <section>
          <h2>Provider Rating</h2>
          {rating ? (
            <>
              <p className="big">{rating.average.toFixed(1)}<span className="unseen"> of 5 stars</span></p>
              <Stars average={rating.average} />
              <p>The average of {count(rating.count, "rating")}</p>
            </>
          ) : <p className="none">Not enough ratings yet</p>}
          <p className="hint">Only Users who went to one of your Events can rate it. They give stars, no text. The average appears from {MIN_RATINGS} ratings on.</p>
        </section>
        <section>
          <h2>Users who like you</h2>
          <p className="big">{likeCount}</p>
          <p className="hint">Your Events come first in their lists, and your upcoming Events appear among the ones they like.</p>
        </section>
      </div>
    </>
  );
}

function Stars({ average }: { average: number }) {
  return (
    <svg className="stars" viewBox="0 0 128 24" aria-hidden="true">
      <defs><linearGradient id="filled"><stop offset={average / 5} stopColor="#ffb01f" /><stop offset={average / 5} stopColor="#fbe3bd" /></linearGradient></defs>
      <path d={[0, 1, 2, 3, 4].map((index) => STAR.replace("M12", `M${12 + index * 26}`).replace("L12", `L${12 + index * 26}`)).join("")} fill="url(#filled)" stroke="#b3541e" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}
