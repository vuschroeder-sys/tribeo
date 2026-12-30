import { inLanguage } from "../letter.ts";
import { sanctionName } from "../lists.ts";
import { to } from "../router.ts";
import { useAnswer } from "../store.tsx";
import { moment, PageTitle, PictureRules, ReportTable, Waiting } from "../ui.tsx";
import { EventTable } from "./EventScreens.tsx";

export function LoginScreen({ loginId, fromReport }: { loginId: string; fromReport: string | undefined }) {
  const { answer: login, refusal } = useAnswer(`login ${loginId}`, (api) => api.getLogin({ loginId }));
  if (!login) return <Waiting refusal={refusal} />;
  const { user, provider } = login;
  return (
    <>
      <PageTitle back={fromReport ? { href: to("report", fromReport), label: "Back to the Report" } : { href: to("search"), label: "Search" }}>{login.email ?? login.firstName ?? login.providerName ?? "Login"}</PageTitle>
      <p className="lead">You see what others on Tribeo can see, the account data, Reports and sanctions. What a User writes for Pairing is private and never shown here.</p>
      <h2>Login</h2>
      <dl className="facts">
        <dt>Registered</dt><dd>{moment(login.registeredAt)}</dd>
        <dt>Accounts</dt><dd>{[user && "User", provider && "Provider"].filter(Boolean).join(" and ") || "None yet"}</dd>
        <dt>Uses Tribeo in</dt><dd>{inLanguage[login.interfaceLanguage]}</dd>
        <dt>Declared to be 18+</dt><dd>{login.declaredAdultAt ? moment(login.declaredAdultAt) : "Not asked, only Users declare it"}</dd>
      </dl>
      {user && (
        <>
          <h2>User account</h2>
          <div className="person">
            {user.photo && <img src={user.photo.url} alt={`Photo of ${user.firstName ?? "this person"}`} />}
            <dl className="facts">
              <dt>First name</dt><dd>{user.firstName ?? "Not given yet"}</dd>
              {!user.photo && <><dt>Photo</dt><dd>None</dd></>}
              <dt>Membership</dt><dd>{user.hasMembership ? "Active" : "None"}</dd>
            </dl>
          </div>
          {user.photo && <><PictureRules of="user" /><div className="actions start"><a className="button line" href={to("delete", "photo", loginId, "", fromReport ?? "")}>Remove only the photo …</a></div></>}
        </>
      )}
      {provider && (
        <>
          <h2>Provider account</h2>
          <dl className="facts">
            <dt>Name</dt><dd>{provider.name}, {provider.category}</dd>
            <dt>Address</dt><dd>{provider.address}</dd>
            <dt>Contact</dt><dd>{[provider.contactEmail, provider.contactPhone, provider.website].filter(Boolean).join(", ")}</dd>
            <dt>Liked by</dt><dd>{provider.likeCount} Users</dd>
          </dl>
          <h3>Events</h3>
          {provider.events.length ? <EventTable caption="Events of this Provider" events={provider.events} /> : <p>None.</p>}
        </>
      )}
      <h2>Reports against this Login</h2>
      {login.reportsAgainst.length ? <ReportTable caption="Reports against this Login" reports={login.reportsAgainst} /> : <p>None.</p>}
      <h2>Reports by this Login</h2>
      {login.reportsBy.length ? <ReportTable caption="Reports by this Login" reports={login.reportsBy} /> : <p>None.</p>}
      <h2>Sanctions</h2>
      {login.sanctions.length ? <ul className="plain">{login.sanctions.map((sanction) => <li key={sanction.statementId}>{moment(sanction.decidedAt)}: {sanctionName[sanction.kind]}{sanction.kind !== "photo" && `, “${sanction.target}”`}. <a href={to("sanctions")}>Statement of Reasons</a></li>)}</ul> : <p>None.</p>}
      <div className="actions start">
        <a className="button line" href={to("file", "login", loginId)}>File a Report …</a>
        <a className="button danger" href={to("delete", "login", loginId, "", fromReport ?? "")}>Delete the Login …</a>
      </div>
    </>
  );
}
