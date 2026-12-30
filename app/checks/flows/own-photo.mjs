/** One red point. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

/** An own photo is shown, stays in the browser and can be taken away. */
export default async ({ check, evaluate, goBack, hasButton, requests, tap, url, write }) => {
  const showsOwnPhoto = () => evaluate(() => [...document.querySelectorAll("img, div")].some((element) =>
    element.offsetParent && (element.src?.startsWith("blob:") || element.style.backgroundImage.includes("blob:"))));

  await tap("Calendar");
  await tap("Open Repair-Café");
  await tap("Get in touch");
  await write("Your first name", "Vera");
  // Answers in place of the computer's file window.
  await evaluate((png) => {
    HTMLInputElement.prototype.click = function () {
      const bytes = Uint8Array.from(atob(png), (letter) => letter.charCodeAt(0));
      const files = new DataTransfer();
      files.items.add(new File([bytes], "me.png", { type: "image/png" }));
      this.files = files.files;
      this.dispatchEvent(new Event("change"));
    };
  }, PNG);
  const before = requests.length;
  await tap("Add your photo");
  await check("own photo is shown from memory", async () => await hasButton("Another photo") && await showsOwnPhoto());
  await tap("Done");
  await goBack();
  await tap("Chats");
  await tap("Your details");
  await check("own photo in the details", showsOwnPhoto);
  const sent = requests.slice(before).filter((request) =>
    !request.url.startsWith("blob:") && !(request.method === "GET" && request.url.startsWith(`${url}assets/`)));
  await check(["nothing was sent anywhere", ...sent.map((request) => `${request.method} ${request.url}`)].join(", "), !sent.length);
  await tap("Change name or photo");
  await tap("Without a photo");
  await tap("Done");
  await check("photo can be taken away again", async () => await hasButton("Change name or photo") && !await showsOwnPhoto());
};
