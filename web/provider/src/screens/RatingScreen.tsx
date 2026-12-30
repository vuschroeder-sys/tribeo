import { MIN_RATINGS } from "../data/api.ts";
import { number, t } from "../i18n.ts";
import { useData } from "../store.tsx";
import { PageTitle } from "../ui.tsx";

const STAR = "M12 2.5l2.9 6.2 6.8.8-5 4.6 1.3 6.7L12 17.5l-6 3.3 1.3-6.7-5-4.6 6.8-.8z";

export function RatingScreen() {
  const { provider: { rating, likeCount } } = useData();
  return (
    <>
      <PageTitle>{t("rating.title")}</PageTitle>
      <p className="lead">{t("rating.lead")}</p>
      <div className="public-numbers">
        <section>
          <h2>{t("rating.rating")}</h2>
          {rating ? (
            <>
              <p className="big">{number(rating.average, 1)}<span className="unseen"> {t("rating.ofStars")}</span></p>
              <Stars average={rating.average} />
              <p>{t("rating.average", { count: rating.count })}</p>
            </>
          ) : <p className="none">{t("rating.none")}</p>}
          <p className="hint">{t("rating.ratingHint", { min: MIN_RATINGS })}</p>
        </section>
        <section>
          <h2>{t("rating.likes")}</h2>
          <p className="big">{likeCount}</p>
          <p className="hint">{t("rating.likesHint")}</p>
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
