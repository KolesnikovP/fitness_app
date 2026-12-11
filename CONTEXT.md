# Fitness App

A workout tracker for lifters: logging workouts, building reusable programs, browsing an exercise library, and sharing progress on a social feed.

## Language

### People and identity

**User**:
A person using the app. Every User has exactly one Account and one Profile.
_Avoid_: Member, customer, lifter (as a system term)

**Account**:
A User's login identity: an email and password. Emails are unique regardless of case.
_Avoid_: Login, credentials, user (when you mean the identity)

**Profile**:
A User's settings and the face they show to other Users: their name (until they choose one, the part of their email before the @), avatar (their initials without one), counts and Posts. Created together with the Account.
_Avoid_: Settings, preferences (as the container), user record

**Unit preference**:
Whether a User sees weights in kilograms or pounds. Unset until the User chooses during Onboarding.
_Avoid_: Units, unit system, weight unit

**Theme preference**:
Whether the app is light, dark, or follows the phone's mode (System, the default). Unlike Unit preference it belongs to the device, not the Account: it is kept on the phone and applies before anyone signs in.
_Avoid_: Dark mode (as the setting), appearance, color scheme (as the setting)

**Time zone**:
The IANA time zone the User is in, such as Europe/Berlin: the phone's, sent with each request that reads a wall clock (starting a Session, for its Session name, and reading Profile counts, for the Streak). Like Theme preference it belongs to the device: it isn't stored on the Profile. When none is sent, it's UTC, never the server's own.
_Avoid_: Profile time zone, location, locale

**Onboarding**:
The steps a new User completes after signing up, before reaching the app. A User whose Unit preference is unset has not finished Onboarding.
_Avoid_: Setup, first run, welcome flow

### Training

**Session**:
One workout a User logs, from start to finish. The word is reserved for this; being logged in is never called a session.
_Avoid_: Training session, workout log, login session

**Session name**:
What a Session is called, at most 60 characters. It's set when the Session starts, to its Routine's name, or for a freeform Session to the weekday and part of the day it started in the User's Time zone ("Thursday's Morning Workout"). After that it changes only when the User renames it; renaming a Session never renames its Routine, and a Routine renamed later doesn't rename its Sessions. Cleared, it goes back to the name it would have been given.
_Avoid_: Title, workout name

**In progress** / **Finished**:
A Session is in progress from when the User starts it until they finish it, and finished after. A User has at most one Session in progress. Only a Session with at least one Set can be finished; one in progress can instead be discarded, which deletes it.
_Avoid_: Active, open, completed, saved

**Freeform session**:
A Session started empty, with Exercises added as the User goes, rather than from a Routine. Once finished, it can be saved as a new Routine.
_Avoid_: Empty workout, quick start

**Session exercise**:
An Exercise added to one Session, holding the Sets logged for it there and an optional note. One started from an Exercise slot can be Swapped. While the Session is in progress, a Session exercise can be removed from it: its logged Sets are deleted with it, and it leaves any Superset it was in. Removing one of a Superset of two takes the other out of it too, since a Superset needs two or more; Sets already logged keep the Superset they were logged in. Removing the only one leaves the Session in progress and empty, as a Freeform session starts.
_Avoid_: Workout exercise, entry, slot (a slot belongs to a routine)

**Set**:
One round of a Session exercise: the weight and the number of reps, with an optional RPE and note. A Set keeps the Exercise actually done (which a Swap can make differ from the one planned), the unit (kg or lb) it was logged in, and the Superset (if any) its Session exercise was in when it was logged, and its Set type.
_Avoid_: Logged set (as a system term), entry

**Set type**:
What kind of round a Set was: normal (the default), warm-up, failure or drop. A warm-up is a lighter Set done to get ready. A failure Set was taken until no more reps were possible. A drop Set was done straight after the Set before it, lighter, without rest. Every Set but a warm-up is a **working Set**: warm-ups count toward no Volume, Best, Personal record or Record tier, and failure and drop Sets count like normal ones. Normal and failure Sets are numbered 1, 2, 3 for each Exercise in their Session exercise, counted all through it as **Last time** places are: after a Swap the Exercise swapped to starts at 1, and a Swap back carries on where its Sets left off. Warm-ups and drop Sets take no number. Like the rest of a Set, its type can be corrected after logging. A Target plans only numbered Sets.
_Avoid_: Set kind, set tag, set category

**Last time**:
An Exercise's Sets in the User's most recent finished Session with a Set of it, whether from a Routine or freeform, as logged and warm-ups included. A swapped Set counts for the Exercise swapped to. While a Session is in progress, its set table shows last time's Set at each place beside today's, in the User's Unit preference. Warm-ups and numbered Sets are placed apart: warm-up 1 with warm-up 1, set 1 with set 1; a drop Set has no place. Places count only the Sets of the Exercise being done now, all through the Session exercise, so after a Swap the Exercise swapped to starts at its own set 1, and a Swap back carries on where its Sets left off; a logged Set of another Exercise shows no last time's Set. A Session exercise with no Target starts with a row still to do for each Set of Last time, in order, each of that Set's Set type and starting from its weight and reps; a Swap starts them over from the Exercise swapped to's Last time. One with a Target and nothing logged yet starts with a warm-up row for each warm-up last time had before its first numbered Set, in order, each starting from last time's warm-up at its place; its mid-Session warm-ups and drop Sets don't come back. The first numbered row after the rows from Last time starts from the last numbered Set logged of the Exercise being done now, else last time's Set at its place, else the Target, and each later one from the nearest working row above it, with Last time or without: a warm-up row, logged or still to do, never sets where a working row starts. Only weight and reps are carried over, and the Set type of a row from Last time; RPE is how that Set felt.
_Avoid_: Previous workout, history (for this), PREV (outside the column heading)

**RPE**:
Rate of perceived exertion: how hard a Set felt, read as how many more reps the User could have done (10 is none left, 9 is one more, down to 5 for five or more). The app offers 5 to 10; the API takes 1 to 10 in half steps. Optional; a Set logged without one has none.
_Avoid_: Effort, intensity, difficulty

**Superset**:
Two or more Session exercises of one Session done back to back, with rest only after the last of them. A Session exercise is in at most one Superset. A Superset of three or more is still a Superset.
_Avoid_: Giant set, circuit, group (as system terms)

**Round**:
One Set of each Session exercise in a Superset. The User rests after a round, not between its Sets.
_Avoid_: Cycle, lap

**Volume**:
The total weight a User moved: the sum of weight × reps over working Sets, in the User's Unit preference. A Set logged in the other unit is converted by the one fixed factor, and a Set at weight 0 adds nothing. A Session's Volume is over its Sets; a week's, over the Sets of the Sessions finished in it.
_Avoid_: Tonnage, total load, work

**Set volume**:
The Volume of one Set: its weight × reps.
_Avoid_: Set tonnage, set load

**Exercise volume**:
The Volume of one Exercise's Sets in one Session. Not the Session's Volume, which is over every Exercise in it.
_Avoid_: Session volume (for this), exercise tonnage

**Best**:
The User's highest value so far, over the working Sets of their finished Sessions, of one measure of an Exercise, with the date it was reached: Estimated 1RM, heaviest weight, Set volume, Exercise volume, or reps in one Session. A Best is not a Personal record: only Estimated 1RM and Rep records make those, and a first Session of an Exercise already has its Bests. Like Personal records, it is worked out from Sets when shown.
_Avoid_: Record, PR, personal best (for this)

**Estimated 1RM**:
The weight a Set suggests the User could lift for one rep, by the Epley formula: weight × (1 + reps / 30), or the weight itself for a 1-rep Set. Weights in lb are converted to kg by one fixed factor first.
_Avoid_: Max, 1RM (as the computed value), e1RM

**Personal record**:
A working Set that beats every earlier working Set of its Exercise by the User, by Estimated 1RM. A finished Session sets at most one per Exercise, with its best Set, and only when an earlier Session has a Set of that Exercise to beat: the first Session of an Exercise sets none, and neither do Sets at weight 0. It follows the Exercise actually done, and is worked out from Sets when shown, so correcting a Set can add or remove one. A Session in progress has the records its Sets set so far, so the User hears of one the moment they log it.
_Avoid_: PR (in the code), achievement

**Rep record**:
A Personal record by weight at the same reps: the heaviest Set at a rep count, beating an earlier Session's Set at those reps.
_Avoid_: Rep PR, rep max

**Record tier**:
How close a Set came to the User's best Estimated 1RM for its Exercise before its Session: gold, silver, bronze or none. Gold is a Set holding a Personal record of either kind; any other Set with weight is silver at 97.5% of that best or more (a tie, or beating it without being the Session's record, is silver), and bronze at 95%. The best is the highest among the Exercise's working Sets with weight in the User's finished Sessions before this one, so a later record never changes an earlier Session's tiers; with no such Set, only a Personal record has a tier. An Exercise's first Session, warm-ups and Sets at weight 0 have none. Like Personal records, it is worked out from Sets when shown.
_Avoid_: Medal (as the term), rank, grade

**Rest timer**:
An optional countdown a User starts between Sets. It lives only on the device and is not part of the Session.
_Avoid_: Rest period (as a stored value), break

### Planning

**Routine**:
A named, reusable plan for a Session: an ordered list of Exercise slots. Starting a Session from a Routine fills it with a Session exercise per slot, in order, with the slots' Supersets.
_Avoid_: Template, workout plan, saved workout

**Exercise slot**:
One Exercise planned in a Routine: its Target, and optionally a rest, a note, Substitutes, and the Superset it's planned in. Editing a Routine replaces its slots.
_Avoid_: Slot exercise, routine exercise, entry

**Target**:
What an Exercise slot plans: a number of Sets, each of so many reps at a weight (in kg or lb). The Sets it plans are the numbered ones, normal and failure: warm-ups and drop Sets logged against it leave its count of Sets still to do as it was. A Session exercise with no Target, freeform or added mid-Session, starts with a row still to do for each Set of its Last time (see **Last time**), or one row with no Last time. Each row is used up as it's logged and stays used up, even once its Set is deleted or made a warm-up: each further row is one the User adds with + Add set, used up as it's logged. Any row still to do can be removed, and stays gone as later Sets are logged: a planned row leaves one fewer, and a row from Last time takes that Set of Last time with it, so the Sets after keep their places beside today's. A weight of 0 means none is planned yet, as for a new lifter who doesn't know theirs: starting the Routine asks for one and saves it. A Session started from a Routine keeps a copy of each slot's Target on its Session exercise, and the User logs the Sets they actually did against it.
_Avoid_: Goal, prescription, planned set

**Substitute**:
An Exercise planned in an Exercise slot to do instead of the slot's own when that can't be done, such as when the equipment is taken. A slot has up to ten, in order, chosen from the whole library; the picker starts filtered to the slot Exercise's Muscle group.
_Avoid_: Alternative, alternate, replacement

**Swap**:
Changing a Session exercise to one of its Substitutes, or back to the planned Exercise, for that Session only. It keeps the Target's sets and reps but not its weight, which was planned for another Exercise. The Routine is unchanged; Sets logged after the Swap record the Exercise swapped to.
_Avoid_: Substitution (as a stored thing), switch

**Replace**:
Changing a Session exercise to any Exercise from the picker, for any reason, such as fixing one added by mistake, for that Session only. Unlike a Swap it isn't limited to the Substitutes, and a Session exercise added during the Session can be Replaced too. Otherwise it works as a Swap does: it keeps the Target's sets and reps but not its weight, the Routine is unchanged, and Sets logged after it record the Exercise replaced with.
_Avoid_: change exercise, substitute (as a verb)

**Program**:
A training plan of weeks, each holding Routines. In v1 every User has one Program with one week that holds all their Routines, and the app shows neither.
_Avoid_: Plan, block, mesocycle

### Exercise library

**Exercise**:
A movement a User can log, such as Bench Press. Every Exercise has a name, one Muscle group and one Equipment type, and may have Secondary muscles, Instructions, an image and an animated demo.
_Avoid_: Movement, lift, move

**Instructions**:
How to do an Exercise, as numbered steps. Every Canonical exercise has them; a Custom exercise has them only if its User wrote some when creating it.
_Avoid_: Description, how-to, guide (as the term)

**Canonical exercise**:
An Exercise that ships with the app. Every User sees it, and no User can change it.
_Avoid_: Built-in, default, stock exercise

**Custom exercise**:
An Exercise a User created. Only that User sees it, and it can be used anywhere a Canonical exercise can.
_Avoid_: User exercise, personal exercise

**Muscle group**:
The main muscles an Exercise trains, from a fixed list (chest, back, quads, ...). An Exercise has exactly one, shown as its primary muscles; the library is filtered by it.
_Avoid_: Body part, target

**Secondary muscles**:
Other muscles an Exercise also trains, from the same fixed list as Muscle group, never including its own: Incline Bench Press trains chest, with triceps and shoulders as Secondary muscles. An Exercise may have none.
_Avoid_: Synergists, accessory muscles, other muscle groups

**Equipment type**:
What an Exercise is done with, from a fixed list (barbell, dumbbell, machine, ...). Used to suggest substitutes, so an Exercise has exactly one.
_Avoid_: Equipment (as a count noun), gear, implement

### Progress and sharing

**Post**:
A finished Session as the User shows it: the Session with its stats and Personal records as they are now, an optional Progress photo, and an optional caption of up to 2,200 characters. Every finished Session has exactly one, from the moment it's finished, and it shares the Session's id. It can't be deleted. A User's Posts, newest first on their Profile, are their record of every workout they've finished; nothing has to be done to publish one. Only its User sees it until there is a feed.
_Avoid_: Share, story, workout post (as the term); History, log, journal (for a User's Posts)

**Carousel**:
A Post exported as 4:5 images to save to Photos and post on Instagram, in order: a cover (the Progress photo with the date and title over it, or the stats without one), the stats, the Personal records if there are any, then the Exercises with their Sets, about four to an image. Once saved it doesn't change when its Post does.
_Avoid_: Slides, gallery, export (as the term)

**Session summary**:
A finished Session written out as text, to paste anywhere, such as into a chat with an AI: its title, date, duration and Volume, every Exercise with every Set (weight × reps, and its Set type when not normal, and the RPE and note when there are any), then its Personal records. Weights are in the User's Unit preference. It leaves out the caption and Progress photo, which are the Post's, and never shortens anything.
_Avoid_: Export, report, log (as the term)

**Progress photo**:
A Post's photo: one picture of the User, to see their body change over time. The User's Posts, in date order, are the timeline of these.
_Avoid_: Post image, selfie, picture (as the term)

**Progress**:
The part of a User's Profile that shows their best Estimated 1RM, and its date, for every Exercise they've done with weight, each opening that Exercise's chart. A best isn't a Personal record: after a first Session of an Exercise, Progress shows its best though no Personal record was set.
_Avoid_: Records, PRs (for the list)

**Streak**:
How many weeks in a row, up to this one, the User has finished at least one Session, with weeks starting on Monday in the User's Time zone. Rest days never break it, and nor does this week before it's over: until the User finishes a Session this week, the Streak runs up to last week.
_Avoid_: Day streak, run, chain
