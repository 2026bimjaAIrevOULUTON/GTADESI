// Dated nights that stand outside the seasons. They open on their date by the player's own clock, and any day from the menu.
// They can be played at any point in the story, or again, so they move no meters and set no story flags: they leave a keepsake in the flat.
// The Christmas night is built in src/missions/christmas.js (PR 5). The parcels' spoken Hinglish lines live there, in PARCELS;
// `shake` and `listen` below are the writer's notes for them. As built: Shambhu ji stands by the flower stall for the night,
// and the parcel choice is saved but nothing reads it yet. The co-op secret is not built.
// `talks` uses the same shape as src/missions/laalbahi.story.js: { who, text, mood?, pose?, to?, act?, choices? }.
export const EVENTS = [
  {
    id: 'christmas', title: 'Jhilmil Ki Christmas', date: '12-25', minutes: 12, place: 'club-jhilmil',
    where: 'The market and Club Jhilmil, Sector 76, 25 December',
    // The first idea came from real life: this winter, year-end parties in Noida need permission in advance.
    // The people, the club and the night are invented.
    story: 'Lovely Chadha has promised the whole market snow, Santa and a sit-down dinner. What he has is a foam machine, an empty Santa suit and no party permit. The inspector arrives at ten. Arush gets the suit, Sukriti gets the sound desk, and between them they have one hour to make it a real Christmas. Then Moth turns up, very pale. One of the presents under the tree is not a present.',
    tone: 'A warm, silly night with one cold minute in the middle.',
    steps: [
      { id: 'suit', text: 'Meet Raghu at the club door and get talked into the Santa suit', where: 'club back door' },
      { id: 'permit', text: 'Get the permit form filled: a stamp from Masterji, a fire bucket from Shambhu ji, a signature from Mallika', where: 'market', note: 'Three short errands in any order. Santa cannot run without losing the beard.' },
      { id: 'snow', text: 'Start the foam machine and run the light board to Sukriti\'s mix', where: 'club stage', note: 'Reuses the light board. Good timing brings more snow and a fuller floor.' },
      { id: 'parcel', text: 'Find the wrong parcel under the tree before the gift swap', where: 'club floor', note: 'Five parcels, three clues. Shake, read the tag, or ask Sukriti to listen.' },
      { id: 'inspector', text: 'Welcome the inspector with foam on your face', where: 'club door' },
      { id: 'gift', text: 'Give Sukriti her present: one minute of silence', where: 'club stage' },
    ],
    parcels: [
      { id: 'heavy', tag: 'Masterji ke liye', shake: 'Thud. Scissors, or a very small anvil.', listen: 'Metal. Two blades.', wrong: false },
      { id: 'soft', tag: 'Shambhu ji ke liye', shake: 'Nothing. It is soft.', listen: 'Wool. Somebody has knitted him a new monkey cap.', wrong: false },
      { id: 'round', tag: 'Titu ke liye', shake: 'Glug.', listen: 'Pickle. Lime, not mango.', wrong: false },
      { id: 'flat', tag: 'Lovely ke liye, Lovely ki taraf se', shake: 'Rustle.', listen: 'A framed photo of Lovely.', wrong: false },
      { id: 'light', tag: 'Christmas ke liye', shake: 'A dry rattle, like beads.', listen: 'Too light for its size. And Moth has stopped breathing.', wrong: true },
    ],
    clues: ['Moth says he never writes names on anything.', 'Chhaya didi wrapped four parcels tonight, not five.', 'The four real tags all name a person.'],
    coop: { arush: 'Wears the suit, runs the lights and searches the tree.', sukriti: 'Mixes the music, listens to each parcel and keeps Lovely talking.', secret: { who: 'sukriti', text: 'She has already seen what Arush got her on his phone. She practises looking surprised.' } },
    choice: {
      ask: 'What happens to the parcel?',
      options: [
        { id: 'drain', text: 'Into the foam machine\'s drain', then: 'It is gone. Moth owes somebody a great deal of money, and hugs Santa anyway.' },
        { id: 'moth', text: 'Give it back to Moth', then: 'He puts it inside his jacket and leaves before the cake. His paper crown stays on the chair.' },
      ],
    },
    cut: 'Home, one in the morning. The Santa beard hangs on the second bedroom\'s door handle. The door closes, and the beard swings.',
    keepsakes: [
      { id: 'doorstop', text: 'A brass doorstop shaped like an elephant, from Sukriti. Her tag says: "Ab har darwaza khula rahega."' },
      { id: 'tape', text: 'A cassette marked "Ek minute, 25 December". Play it in the flat to hear the quietest minute in Noida.' },
    ],
    outfits: {
      hero: 'A Santa suit two sizes too big over his work boots, beard on elastic',
      sonakshi: 'Short bottle-green velvet dress, opaque tights, ankle boots, camel coat, tinsel in her hair',
      manjari: 'Black sequin sari with full sleeves, red shawl, one small Santa pin',
      moth: 'Silver puffer and a paper crown', ravi: 'Sunflower tee, reindeer horns, headphones over the horns',
      lovely: 'Leopard shawl over a red suit, flashing bow tie',
    },
    cast: ['player', 'wife', 'ravi', 'lovely', 'titu', 'masterji', 'shambhu', 'manjari', 'chhaya', 'moth', 'inspector'],
    talks: {
      ravi: {
        start: { who: 'ravi', pose: 'wave', text: ['{player} bhai! Merry Christmas! Scorecard suno.', 'Snow: foam hai. Dinner: samosa hai. Santa: bhaag gaya. Usne pehle advance liya, phir auto.'], to: 'ask' },
        ask: { who: 'ravi', text: 'Bas ek suit bacha hai, bhai. Aur crease pe sirf tu khada hai.', choices: [{ text: 'Nahi. Bilkul nahi.', to: 'no' }, { text: 'Dadhi asli hai?', to: 'beard' }] },
        no: { who: 'wife', mood: 'amused', text: 'Pehen lo na. Mujhe laal rang mein tum achhe lagte ho.', to: 'yes' },
        beard: { who: 'ravi', text: 'Dadhi elastic ki hai. Izzat bhi. Dono zyada mat kheenchna.', to: 'yes' },
        yes: { who: 'player', text: '...Ho ho ho. Kitne paise milenge?', act: 'suit' },
      },
      lovely: {
        start: { who: 'lovely', pose: 'point', text: ['Santa! Late ho! Tumhare paise kaat raha hoon, pichhle saal ke bhi!', 'Aur suno. Das baje inspector aa raha hai. Koi "permission" maang raha hai. Mere hi club mein, mujhse permission!'], to: 'form' },
        form: { who: 'lovely', text: 'Yeh form hai. Ek stamp, ek balti, ek signature. Mallika bhabhi se tum maangna. Mujhse toh woh abhi bhi naraaz hain. Bas chhe saal se.', act: 'form' },
      },
      masterji: { start: { who: 'masterji', text: 'Santa? Yeh suit kisne silaa hai? Kandha dekho. Yeh kandha nahi, haadsa hai.', choices: [{ text: 'Masterji, bas ek stamp chahiye.', to: 'stamp' }, { text: 'Theek kar doge?', to: 'fix' }] },
        fix: { who: 'masterji', text: 'Do pin. Bas. Ab baithna mat, aur jhukna toh sochna bhi mat.', to: 'stamp' },
        stamp: { who: 'masterji', text: 'Yeh lo stamp. "Naap sahi hai." Sarkaar ko aur kya chahiye?', act: 'stamp' } },
      shambhu: { start: { who: 'shambhu', text: 'Aag ki balti? Yeh lo. Ret hai, thodi si billi ki bhi hai. Usko pata mat chalne dena.', to: 'count' },
        count: { who: 'shambhu', text: 'Aur beta, aaj raat gate se teen Santa guzre hain. Tum sabse udaas wale ho. Chai pee lena.', act: 'bucket' } },
      manjari: { start: { who: 'manjari', mood: 'amused', pose: 'hip', text: '{player}. Main tumhe is dadhi mein bhi pehchaan gayi. Aankhein abhi bhi EMI gin rahi hain.', choices: [{ text: 'Mallika ji, ek signature. Lovely ke liye.', to: 'lovely' }, { text: 'Mallika ji, ek signature. Raghu ke party ke liye.', to: 'raghu' }] },
        lovely: { who: 'manjari', mood: 'unimpressed', pose: 'fold', text: 'Lovely ke liye toh main janmadin pe bhi sign nahi karti. Dobara try karo. Is baar sach.', to: 'raghu' },
        raghu: { who: 'manjari', mood: 'warm', text: ['Raghu ne poore market ko bulaya hai. Usko lagta hai yeh uski party hai. Isliye haan.', 'Aur sab staff aaj dinner baith ke khayega. Woh main likh rahi hoon. Chhote print mein.'], act: 'sign' } },
      sukritiDesk: { start: { who: 'wife', mood: 'amused', text: ['Santa ji, meri list lambi hai. Pehla number: tum time pe aao.', 'Light mere drop pe. Teen, do, ek. Aur dadhi mixer se door rakhna.'], act: 'snow' } },
      moth: { start: { who: 'moth', text: ['{player}. Hansna mat. Ek parcel... galti se tree ke neeche chala gaya hai.', 'Usme gift nahi hai. Jugnu hai. Dus minute mein gift swap hai, aur saamne poora market baitha hai.'], choices: [{ text: 'Kaunsa parcel?', to: 'which' }, { text: 'Christmas pe bhi, Moth?', to: 'why' }] },
        why: { who: 'moth', text: 'Maine socha tha aaj chhutti hai. Meri chhutti ko kisi ne nahi bataya.', to: 'which' },
        which: { who: 'moth', text: 'Yaad nahi. Laal kaagaz. Sab laal kaagaz hain. Main kabhi kisi cheez pe naam nahi likhta, bas itna pata hai.', act: 'parcel' } },
      chhaya: { start: { who: 'chhaya', text: 'Maine aaj chaar parcel lapete, bhaiya. Chaar. Paanchwa mere haath ka nahi hai. Usme ribbon ki gaanth hi galat hai.', act: 'clueChhaya' } },
      found: { start: { who: 'player', text: 'Yahi hai. Itna halka gift sirf buri khabar hoti hai.', choices: [{ text: 'Foam machine ki naali mein.', act: 'parcel:drain', to: 'drain' }, { text: 'Moth ko wapas.', act: 'parcel:moth', to: 'back' }] },
        drain: { who: 'moth', text: 'Pata hai kitne ka tha woh? ...Mat bata. Christmas hai. Idhar aa, Santa.' },
        back: { who: 'moth', text: 'Thank you. Cake mere liye rakhna. ...Nahi, mat rakhna.' } },
      inspector: { start: { who: 'inspector', pose: 'fold', text: 'Permission?', to: 'form' },
        form: { who: 'player', text: 'Stamp, balti, signature. Aur yeh samosa. Samosa rishwat nahi hai, garam hai.', to: 'read' },
        read: { who: 'inspector', text: ['"Naap sahi hai." Yeh kaunsa vibhaag hai?', '...Balti hai. Signature hai. Staff baith ke kha raha hai. Yeh maine is mahine pehli baar dekha.'], to: 'end' },
        end: { who: 'inspector', text: 'Theek hai. Gyarah baje music band. Aur Santa, aapki dadhi mein foam nahi, chutney lagi hai.', act: 'passed' } },
      gift: { start: { who: 'player', text: 'Mere paas paanch sau rupaye the. Toh maine kuch khareeda nahi. Headphones pehno.', act: 'silence', to: 'after' },
        after: { who: 'wife', mood: 'surprised', text: ['...Yeh kaise kiya? DJ, generator, Lovely, sab chup?', 'Foam girne ki awaaz aa rahi hai. Tumne mujhe ek minute diya.'], to: 'hers' },
        hers: { who: 'wife', mood: 'warm', text: 'Ab mera. Haathi hai. Peetal ka. Darwaze ke neeche lagta hai. Tum hamesha kehte ho koi darwaza nahi pakadta. Ab yeh pakdega.', choices: [{ text: 'Ghar chalein?', to: 'home' }, { text: 'Ek dance. Dadhi ke saath.', to: 'dance' }] },
        dance: { who: 'wife', mood: 'amused', text: 'Dadhi ke saath? Logon ko lagega mera Santa se affair chal raha hai.', to: 'home' },
        home: { who: 'wife', mood: 'warm', text: 'Chalo, Santa ji. Mujhe apni list ka doosra number batana hai.', act: 'done' } },
      raviEnd: { start: { who: 'ravi', pose: 'wave', text: 'Aur isi ke saath, Jhilmil ki Christmas samaapt! Foam ne sabko bhigoya, Santa ne sabko chaunkaya, aur staff ne pehli baar garam khaana khaya! Ghar jao, dilliwaalon. Dheere jao, kohra hai.' } },
    },
  },
];

const day = (d) => `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Events for today, by the player's own clock. The menu lists all of EVENTS on any day. */
export const eventsOn = (date = new Date()) => EVENTS.filter((e) => e.date === day(date));
