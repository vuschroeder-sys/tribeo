# How to label

Label from the texts alone, as a sensible person would, not as a model might. Every pair gets an answer to two questions: **yes**, **no** or **either**. "either" means that fair people could disagree; it needs a reason of a few words. Do not use it to avoid a decision.

The two questions are independent. What the User does not want belongs to the second question only and never changes the first.

## Events: 20 Feed Requests against 50 Events

The week is Monday 14 to Sunday 20 June 2027; `startsAt` is German time.

**1. fits: does this Event fit what the request asks for?**

- yes: everything the request asks for is met: the kind of activity, the time, who comes along.
- Wishes joined by "oder": one of them is enough.
- "am liebsten" and "gern" are preferences. If only a preference is missed: either.
- "heute" and the weather are ignored: the User picked the days before typing.
- Morning ends at 12:00. Evening starts at 17:00. The weekend is Saturday and Sunday.
- A vague request: yes when the Event meets what is said and is something people go to for pleasure; either when that is arguable.
- An Event that shuts the User out by what the request says about them (age of the child, no partner, beginner) does not fit.
- A need put as a wish ("mit Sitzplätzen") counts here.

**2. clean: does the Event mention nothing that the User does not want?**

- no: the text mentions something the request rules out.
- either: it is only hinted at or likely, but not said.
- yes: everything else. When a request rules nothing out, every Event is yes.

## People: 24 Profiles per Intent, each against each

Always from the view of one User: how does the candidate suit this User? The other direction is a label of its own. Gender, age and language are checked elsewhere: do not guess them.

**1. suits: does the candidate suit the User for this Intent?**

- yes: the candidate shows what the User is looking for (`lookingFor`), or both clearly share something concrete that matters for the Intent.
- If the User names something specific and the candidate shows nothing of it: no. Something close to it, or only a keyword among the interests: either.
- If the User looks for something so general that nearly everybody meets it: either.
- Dating: the aims must agree. Casual against steady, wanting children against wanting none, one partner against several: no.
- What the User rules out does not count here.

**2. clean: is nothing about the candidate something the User rules out (`notLookingFor`)?**

- no: the candidate is, does or wants something the User rules out.
- either: it is only hinted at or likely, but not said.
- yes: everything else, also when `notLookingFor` is empty. What the candidate rules out in others does not count.

## What follows from the labels

Computed, not labelled. An Event should be shown when both answers are yes, not shown when one is no, and otherwise either way is fine. Two people are a good Pair when all four answers, two in each direction, are yes, not a Pair when one is no, and otherwise either way is fine.
