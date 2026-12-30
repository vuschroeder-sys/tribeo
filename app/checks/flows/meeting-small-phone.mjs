import { meetingSteps } from "../meeting.mjs";

/** Meeting people at 360 x 640. */
export default async (page) => {
  const { check, fitsWidth, goBack, has, picture, size, tap, write } = page;
  const { fillProfile, findPair, switchPairing } = meetingSteps(page);

  await size(360, 640);
  await tap("Calendar");
  await tap("Open Repair-Café");
  await tap("Get in touch");
  await write("Your first name", "Vera");
  await tap("Done");
  await switchPairing();
  await check("Pairing asks for the missing photo", () => has(/needs a photo/));
  await tap("Drawing 2");
  await tap("Next");
  await fillProfile();
  await tap("Age: From to");
  await check("wishes fit", fitsWidth);
  await picture("small-wishes");
  await tap("Done");
  await findPair();
  await check("Event page fits", fitsWidth);
  await picture("small-pair");
  await tap("Open Event Chat");
  await check("chat fits", fitsWidth);
  await goBack();
  await goBack();
  await tap("Chats");
  await check("chats and four tabs fit", fitsWidth);
  await picture("small-chats");
  await tap("Your details");
  await check("details fit", fitsWidth);
};
