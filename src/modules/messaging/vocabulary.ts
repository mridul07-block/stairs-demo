/*
 * The everyday words the assistant may pass on when it asks for a second opinion (see redact.ts).
 * Anything not here is hidden, so a name can only get through if it is also an ordinary word.
 * For that reason the list leaves out ordinary words that are common given names (April, June,
 * Rose, Mark, Raj, Lena and so on). Add words freely, but never names of people.
 */

const WORDS = `
a an the and or but if so because as of at by for from in into on onto to with without about
after before during between over under up down out off near around through than then there here
this that these those it its i me my mine myself we us our ours you your yours he she they them
their his her him who whom whose what which when where why how all any both each every few more
most much many some such no not nor only own same other another too very just also even still yet
again once ever never always often sometimes usually maybe perhaps please thanks thank sorry yes
ok okay sure hi hello hey dear sir madam mam maam team bye welcome regards

be am is are was were been being have has had do does did done can could will would shall should
may might must need want wish like love get got give gave take took make made go went gone come
came see saw seen know knew think thought say said tell told ask call speak talk write send sent
receive check confirm book reserve schedule reschedule change move shift cancel postpone delay stop
start begin continue finish end join renew extend pay paid buy bought sell cost charge refund return
help try use visit attend miss wait reach arrive leave left open close shut work run walk sit stand
lift bend climb sleep play train exercise stretch swim cycle jog drive travel feel hurt injure
recover heal improve treat suggest recommend advise show share let allow find look search choose
pick prefer decide plan remind forget remember understand explain mean happen keep put bring meet
discuss update add remove include apply offer provide accept agree guide reply respond answer

don't can't won't isn't aren't wasn't weren't doesn't didn't couldn't wouldn't shouldn't haven't
hasn't hadn't i'm i've i'd i'll it's that's there's what's where's when's who's how's let's you're
we're they're you've we've you'll we'll dont cant wont isnt doesnt didnt im ive whats thats pls plz

time day date today tomorrow yesterday tonight morning afternoon evening night noon week weekend
weekday month year hour minute mins min hr hrs am pm monday tuesday wednesday thursday friday
saturday sunday january february march july august september october november december now later
soon early late next last first second third previous following daily weekly monthly earlier
earliest latest sooner soonest

appointment booking slot session package membership member trial class batch group program
programme assessment consultation consult therapy physio physiotherapy physiotherapist therapist
doctor dr coach trainer strength training fitness gym studio clinic center centre branch location
address map directions parking floor building road street area place nearby nearest nearer closer
closest home online offline video massage sports sport rehab rehabilitation recovery treatment
workout running runner marathon cricket football tennis badminton yoga pilates gait posture
ergonomic desk office stairs

pain ache injury sprain strain stiff stiffness swelling swollen sore soreness numb numbness tingling
weak weakness surgery operation fracture ligament muscle joint bone nerve disc slip spine back neck
shoulder elbow wrist hand finger hip knee ankle foot feet heel toe leg arm thigh calf hamstring head
jaw chest lower upper right both side sciatica arthritis tendon acl meniscus frozen pregnancy
pregnant postnatal prenatal senior elderly child kid age old young mother father mom dad mum wife
husband son daughter parent brother sister friend family self

price pricing fee rate amount total money rupees rs inr payment upi card cash gpay phonepe paytm
bill invoice receipt gst discount coupon free balance credit remaining expire expiry expired
validity valid due pending advance emi installment cheaper cheap expensive costly

good bad better best worse worst great nice fine well new big small long short quick fast slow easy
hard difficult possible available busy full empty closed ready able unable different wrong correct
real important urgent serious little bit lot enough high low higher bigger smaller longer shorter
faster

number phone message whatsapp email mail website link form details information info question query
doubt issue problem complaint feedback review staff manager owner person human someone anyone
somebody anybody one two three four five six seven eight nine ten half couple single double per
times thing things something anything nothing everything way

kal aaj abhi baad pehle kab kahan kaha kitna kitne kya kyun kaise hai hain ho hoga tha thi nahi
nahin haan ji mujhe mera meri mere hum aap apna karna karo kar chahiye chahta chahti milega milegi
sakta sakti sakte hoon se ko ka ki ke par mein aur ya bhi toh dard paisa paise samay din subah
shaam raat baje batao bataiye bolo band khula

koramangala indiranagar ulsoor whitefield bel hsr jayanagar hebbal marathahalli bellandur sarjapur
yelahanka domlur bengaluru bangalore layout nagar stage block main cross

name naam strong already since until till while ago within against across along inside outside
above below behind front top bottom middle part whole rest kind type sort case reason idea option
choice chance moment whether though although however instead otherwise else either neither others
anywhere somewhere everywhere nowhere everyone everybody nobody none actually really currently
recently probably definitely exactly almost quite rather together alone away ahead forward further
far glad worried afraid interested hoping wondering stuff people man woman boy girl customer client
patient user account profile record history report result test scan xray mri prescription medicine
tablet hospital insurance claim company corporate job school college student game match race event
competition season level beginner advanced intermediate weight loss gain fat diet nutrition health
healthy fit body core mobility flexibility movement motion range warm cool hot cold ice heat stress
tired fatigue energy breath breathing heart blood pressure sugar diabetes thyroid bp fell fall
accident twisted pulled torn tear broke broken operated replaced replacement chronic acute severe
mild sharp dull constant sudden timing holiday festival duration length female male women men
ladies gents children adult experience experienced qualified certified specialist expert equipment
machine treadmill shower locker room ac wheelchair ground upstairs wear clothes shoes towel water
bottle food eat language english hindi kannada tamil telugu response hear heard listen read sign
register registration signup login app download install error failed stuck transfer pause hold
freeze upgrade downgrade switch convert split partner spouse gift voucher referral refer terms
conditions policy rule notice penalty waive waiver exception request kindly appreciate grateful
awesome amazing excellent terrible poor unhappy disappointed angry rude unprofessional
`;

const KNOWN: ReadonlySet<string> = new Set(WORDS.split(/\s+/).filter(Boolean));

/** Endings a known word may carry: "sessions", "booked", "moving", "mother's". */
const ENDINGS = ["'s", 'ies', 'es', 's', 'ed', 'd', 'ing', 'ly'] as const;

/** True for an everyday word on the list, in any of its plain forms. Case does not matter. */
export function isKnownWord(word: string): boolean {
  const plain = word.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  if (KNOWN.has(plain)) return true;
  for (const ending of ENDINGS) {
    if (!plain.endsWith(ending) || plain.length - ending.length < 2) continue;
    const stem = plain.slice(0, -ending.length);
    if (KNOWN.has(stem)) return true;
    // "injuries" is "injury", "moving" is "move", "running" is "run".
    if (ending === 'ies' && KNOWN.has(`${stem}y`)) return true;
    if ((ending === 'ing' || ending === 'ed') && KNOWN.has(`${stem}e`)) return true;
    if (stem.length > 2 && stem.at(-1) === stem.at(-2) && KNOWN.has(stem.slice(0, -1))) return true;
  }
  return false;
}
