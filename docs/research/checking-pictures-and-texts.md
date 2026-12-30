# Who checks new pictures and Event texts?

Read on the providers' own pages on 2026-12-30. Nothing was sent, opened or tested, so how well each one works on our kind of pictures is **unknown**. The program only hides; an Admin decides (SPEC.md, moderation).

**Recommendation: Amazon Rekognition in Frankfurt for pictures, Azure AI Content Safety in Germany for Event texts.** Rekognition is the closest match to our rule, because it names underwear, exposed breasts, buttocks and genitals separately. It has no German text check, which Azure has. Together they cost about $2 a month for 1,000 pictures and 1,000 texts. Before deciding, try both on a few hundred licensed pictures and made-up texts.

| | Underwear or nudity? | Violence, hate | German text | 1,000 / 10,000 pictures a month |
|---|---|---|---|---|
| **Amazon Rekognition** | Yes, [separate labels](https://docs.aws.amazon.com/rekognition/latest/dg/moderation-api.html) | Violence, weapons, Nazi and extremist symbols | No | [$1.20 / $12](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRekognition/current/eu-central-1/index.json); new accounts [start free](https://aws.amazon.com/rekognition/pricing/) |
| **Azure AI Content Safety** | Only [levels](https://learn.microsoft.com/en-us/azure/ai-services/content-safety/concepts/harm-categories) from "racy" to "explicit" | Violence, hate, self-harm | [Yes](https://learn.microsoft.com/en-us/azure/ai-services/content-safety/language-support), and English | [$0.75 / $7.50](https://prices.azure.com/api/retail/prices?$filter=contains(productName,'Content%20Safety')); [free tier](https://azure.microsoft.com/en-us/pricing/details/content-safety/) up to 5,000 |
| **Sightengine** (France) | Yes, [very fine](https://sightengine.com/docs/advanced-nudity-detection-model-2.1) | [Yes](https://sightengine.com/docs/models) | [Word rules only](https://sightengine.com/faq/languages-for-text-moderation), no AI model | About [$29 / $89](https://sightengine.com/pricing), if four checks run per picture |
| **Google Vision SafeSearch** | Only ["adult" and "racy"](https://docs.cloud.google.com/vision/docs/detecting-safe-search) | Violence; no hate | No | [Free / $13.50](https://cloud.google.com/vision/pricing) |
| **NudeNet**, on our own server | Yes, [covered and exposed](https://github.com/notAI-tech/NudeNet) body parts | No | No | No fee, only computing time |

Event texts at Azure: $0.375 per 1,000 blocks of 1,000 characters. A full Event text is two blocks, so 10,000 texts cost about $7.50; the free tier covers 5,000 blocks a month.

OpenAI's moderation is [free](https://developers.openai.com/api/docs/guides/moderation), but it judges hate in text only, has a single "sexual" class for pictures, and forbids sending it suspected abuse pictures. A filter cannot promise that.

## Where the data goes

- **Rekognition:** can run in [Frankfurt](https://docs.aws.amazon.com/general/latest/gr/rekognition.html). By default AWS [may store pictures, also outside the region, and train on them](https://aws.amazon.com/service-terms/) (50.3). An [opt-out](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ai-opt-out.html) stops this and **must be set before the first picture**. The [data contract](https://aws.amazon.com/compliance/gdpr-center/) includes the EU clauses.
- **Azure:** [stores no input, trains on none, stays in the chosen region](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/content-safety/data-privacy); the price list includes Germany West Central. The contract was not read.
- **Google:** [not written to disk, no training](https://docs.cloud.google.com/vision/docs/data-usage), with an [EU address](https://docs.cloud.google.com/vision/docs/ocr) and a data contract.
- **Sightengine:** [deletes after processing, no training](https://sightengine.com/policies/privacy), [contract with EU clauses](https://sightengine.com/policies/dpa). It uses [American companies too](https://sightengine.com/policies/subprocessors); a fixed region is for Enterprise customers only.
- **NudeNet:** nothing leaves our server. Its licence (AGPL-3.0) may require us to publish our own code, and its maintainer is looking for successors.

Amazon, Microsoft and Google are American companies, so ADR 0005 applies even with servers in the EU: contract, no training, and an entry in the transfer assessment.

## Pictures of abused children: questions for the lawyer

No option here is a safeguard against them. Amazon says Rekognition [does not detect whether a picture is illegal](https://aws.amazon.com/rekognition/faqs/), naming abuse pictures. Comparing with lists of known pictures (such as PhotoDNA) is a separate service, not examined here. What these providers do when they receive such a picture was not found, except that OpenAI [keeps it for review](https://developers.openai.com/api/docs/guides/your-data) in its other services.

1. **Reporting.** Hosts of any size must report suspected crimes that threaten life or safety ([DSA Art. 18](https://prighter.com/resources/laws/dsa/articles/article-18)), in Germany to the [BKA](https://www.bka.de/EN/OurTasks/Remit/CentralAgency/DigitalServicesAct/FAQS/FAQS.html). Does this cover every such picture, and how do we get access to its portal?
2. **Possession.** Having such a picture is a crime; [§ 184b (5) StGB](https://www.gesetze-im-internet.de/stgb/__184b.html) exempts professional duties. The BKA says sending it as evidence is not a crime. May an Admin look at it, and how long may or must we keep it?
3. **Hiding.** Is hiding a picture until an Admin has looked already a restriction that needs a Statement of Reasons ([DSA Art. 17](https://prighter.com/resources/laws/dsa/articles/article-17))?
4. **Dating photos.** On what legal basis may they go to an outside checker, and what must the privacy notice say?
