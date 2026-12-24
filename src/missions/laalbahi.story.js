// "Laal Bahi" (The Red Ledger): every word spoken in the mission, as plain data.
// A talk is a set of nodes. A node is { who, text, mood?, pose?, to?, act?, choices? }.
//   text     one line, or a list of lines said one after another
//   choices  [{ text, to, vibe?, act? }]; vibe moves Mallika's mood meter
//   to       next node when there is no choice; leaving it out ends the talk
//   act      a name the mission reacts to
// The cast is original. Raghu, Moth and Devyani began in the Raat Ki EMI story kit.
// Ids (ravi, manjari, ...) are older names. They stay fixed so models and saves keep matching; only the names shown change.
// {player} and {wife} are filled in from THEME.names, so the leads can be renamed in one place.

export const CAST = {
  player: { name: '{player}', color: '#8fd6e8' },
  ravi: { name: 'Raghu "Radio" Pal', color: '#ffc93c' },
  shambhu: { name: 'Shambhu "CCTV" ji, Gate 3', color: '#b9c7d6' },
  masterji: { name: 'Masterji "Aadha Inch"', color: '#d8c7a0' },
  chhaya: { name: 'Chhaya "Do Number" didi', color: '#ff9d5c' },
  manjari: { name: 'Mallika "Laal Bahi" Chadha', color: '#ff7a6b' },
  titu: { name: 'Titu "Blind Spot"', color: '#a8b4c4' },
  lovely: { name: 'Lovely "Cash Only" Chadha', color: '#e2a8ff' },
  moth: { name: 'Nakul "Moth" Gill', color: '#cfe86a' },
};

/** What the flower stall sells. clue: why it is right or wrong, for whoever edits this next. */
export const FLOWERS = {
  gulab: { name: 'laal gulab', price: 200, color: 0xc0162c, clue: 'Her husband brought roses with every lie.' },
  genda: { name: 'genda', price: 60, color: 0xff9a12, clue: 'Right. Her nani grew marigolds.' },
  mogra: { name: 'mogra gajra', price: 80, color: 0xfaf6e6, clue: 'She sneezes.' },
  lily: { name: 'safed lily', price: 350, color: 0xf4f7ff, clue: 'She thinks somebody died.' },
};

export const VIBE = { start: 3, pass: 5, max: 6 };

export const TALKS = {
  // ---------- 1. Raghu's problem ----------
  ravi: {
    start: { who: 'ravi', pose: 'wave', text: ['{player} bhai! Aao aao. Aaj ka scorecard suno.', 'Teen raat kaam. Zero rupaye. Aur yeh chai bhi udhaar ki.'], to: 'club' },
    club: { who: 'ravi', text: 'Club Jhilmil. Lovely Chadha bolta hai mera naam list mein hai hi nahi. Jaise main teen raat wahan apni khushi se cable kha raha tha.',
      choices: [{ text: 'Asli hisaab kahan rakha hai?', to: 'bahi' }, { text: 'Chal, Lovely se seedha baat karte hain.', to: 'bouncer' }] },
    bouncer: { who: 'ravi', text: 'Seedha? Uske bouncer ka haath dekha hai? Usme poora tandoor aa jaye.', to: 'bahi' },
    bahi: { who: 'ravi', text: ['Ek laal bahi hai. Office mein, desk pe. Usme sabka naam hai. Mera bhi.', 'Aur andar sirf ek insaan pahuncha sakti hai. Mallika Chadha. Lovely ki bhabhi. Market mein boutique hai unka.'],
      choices: [{ text: 'Main unse baat karta hoon.', to: 'phool' }, { text: 'Unka naam sunke sab log comb kyun nikaal rahe hain?', to: 'comb' }] },
    comb: { who: 'ravi', text: 'Kyunki woh sabko yaad rakhti hain, bhai. Bas achhe se nahi.', to: 'phool' },
    phool: { who: 'ravi', text: ['Phool leke jaana. Par sahi wale. Is mahine gyarah aadmi galat phool leke gaye. Gyarah. Poori team all out.', 'Pehle pooch le. Gate pe Shambhu ji, aur market mein Masterji jo unke blouse silte hain.', 'Yeh le, paanch sau. Udhaar hai. Commentary free hai.'], act: 'accept' },
  },
  raviLater: { start: { who: 'ravi', text: 'Score abhi bhi wahi hai, bhai. Zero. Tu crease pe hai, main commentary box mein hoon.' } },
  raviPaid: { start: { who: 'ravi', pose: 'wave', text: ['Lifafa mil gaya! Overtime ke saath! {player} bhai ne maidan ke baahar maara hai, aur gend seedha mere bank mein!', 'Ab ek kaam aur. Mera naam credits mein daal de.'] } },
  raviUnpaid: { start: { who: 'ravi', text: 'Bahi mil gayi thi na? ...Achha. Koi baat nahi, bhai. Chai peeyega? Udhaar ki hai.' } },

  // ---------- 2. Clues ----------
  shambhu: {
    start: { who: 'shambhu', text: 'Mallika madam ko phool? Beta, pehle mere dustbin se pooch lo. Is hafte chaar dozen laal gulab aaye hain usme.',
      choices: [{ text: 'Gulab se kya dushmani hai?', to: 'gulab' }, { text: 'Toh mogra? Gajra sabko pasand hai.', to: 'mogra' }] },
    gulab: { who: 'shambhu', text: 'Unke pati jab bhi jhooth bolte the, gulab laate the. Bahut gulab aate the, beta.', to: 'mogra2' },
    mogra2: { who: 'shambhu', text: 'Aur mogra toh sochna bhi mat. Ek baar gajra pehna tha. Itna chheenki ki lift ruk gayi.', act: 'clueGate' },
    mogra: { who: 'shambhu', text: 'Ek baar pehna tha. Itna chheenki ki lift ruk gayi. Teen log andar the. Ek ab tak seedhi leta hai.', to: 'gulab2' },
    gulab2: { who: 'shambhu', text: 'Aur gulab unke pati laate the. Har jhooth ke saath ek dozen. Bahut gulab aate the, beta.', act: 'clueGate' },
  },
  shambhuLater: { start: { who: 'shambhu', text: 'Gulab nahi. Mogra nahi. Mera dustbin khaali hai, beta, usko khaali rehne do.' } },
  masterji: {
    start: { who: 'masterji', text: 'Naap dene aaye ho ya naap lene? Mallika ji ke baare mein poochna hai toh line mein lago. Subah se tum chauthe ho.',
      choices: [{ text: 'Mujhe unki naap nahi, unki pasand jaanni hai.', to: 'nani' }, { text: 'Bhabhi ko kaunsa phool pasand hai?', to: 'naam' }] },
    naam: { who: 'masterji', text: 'Pehla sabak: bhabhi mat bolna. Board pe naam likha hai, padhna seekho.', to: 'nani' },
    nani: { who: 'masterji', text: ['Unki nani ka khet tha, Hapur side. Raat ko truck bhar ke Ghazipur mandi jaata tha. Peela, narangi, boriyon mein.', 'Woh kehti hain, jo phool mandir, shaadi aur truck, teeno pe chale, wahi asli phool hai.'], to: 'end' },
    end: { who: 'masterji', text: 'Aur beta, unse jhooth mat bolna. Woh silaai aur jhooth, dono ka taanka door se pakad leti hain.', act: 'clueTailor' },
  },
  masterjiLater: { start: { who: 'masterji', text: 'Peela, narangi, boriyon mein. Aur naam se bulaana. Ab jao, meri machine garam hai.' } },

  // ---------- 3. The flower stall ----------
  chhaya: {
    start: { who: 'chhaya', text: 'Bolo bhaiya, kisko manaana hai? Biwi, boss, ya bhagwan? Rate teeno ka alag hai.',
      choices: [{ text: 'Laal gulab, ek dozen. ₹200', act: 'buy:gulab', to: 'gulab' }, { text: 'Genda, poora guchha. ₹60', act: 'buy:genda', to: 'genda' }, { text: 'Mogra ka gajra. ₹80', act: 'buy:mogra', to: 'mogra' }, { text: 'Safed lily, imported. ₹350', act: 'buy:lily', to: 'lily' }] },
    gulab: { who: 'chhaya', text: 'Gulab! Original soch hai, bhaiya. Aaj sirf solah log le gaye.' },
    genda: { who: 'chhaya', text: 'Genda? Ya toh kisi ki baraat hai, ya tum samajhdaar ho.' },
    mogra: { who: 'chhaya', text: 'Khushboo itni ki lift tak jaayegi. Rumaal rakh lena.' },
    lily: { who: 'chhaya', text: 'Imported hai. Sabzi mandi ke us paar se.' },
  },

  // ---------- 4. Mallika ----------
  empty: { start: { who: 'manjari', mood: 'unimpressed', pose: 'fold', text: 'Khaali haath? Kam se kam confidence toh laaye ho. Woh bhi chhota size.', act: 'leave' } },
  gulab: { start: { who: 'manjari', mood: 'unimpressed', pose: 'fold', text: ['Laal gulab. Wah. Number barah.', 'Pichhle gyarah ne bhi yahi socha tha ki main koi Valentine ka hoarding hoon.'], to: 'out' },
    out: { who: 'manjari', mood: 'amused', pose: 'point', text: 'Shambhu ji ka dustbin gate ke baayein hai. Jaate jaate daal dena.', act: 'reject' } },
  mogra: { start: { who: 'manjari', mood: 'surprised', text: 'Mogra? Kisi ne tumhe bataya nahi ki main... aa... aa...', to: 'sneeze' },
    sneeze: { who: 'manjari', mood: 'sneeze', pose: 'sneeze', text: 'AACHHOO!', act: 'sneeze', to: 'out' },
    out: { who: 'manjari', mood: 'unimpressed', pose: 'point', text: 'Baahar. Abhi. Isse pehle ki doosri wali tumhari shirt pe aaye.', act: 'reject' } },
  lily: { start: { who: 'manjari', mood: 'surprised', text: 'Safed lily. Kaun guzar gaya?', to: 'out' },
    out: { who: 'manjari', mood: 'amused', pose: 'point', text: 'Itna mehenga afsos pehli baar dekha hai. Jao, koi khushi wala phool leke aao.', act: 'reject' } },

  genda: {
    start: { who: 'manjari', mood: 'surprised', text: '...Genda.', act: 'take', to: 'smell' },
    smell: { who: 'manjari', mood: 'warm', pose: 'take', text: ['Aadmi yahan gulab leke aate hain. Tum poori mandi ki khushboo utha laaye ho.', 'Baitho mat. Abhi sirf phool paas hua hai, tum nahi.'], to: 'q1' },
    again: { who: 'manjari', mood: 'amused', pose: 'hip', text: 'Phir aa gaye. Genda abhi taaza hai, tumhari kismat bhi dekh lete hain.', to: 'q1' },
    q1: { who: 'manjari', mood: 'amused', pose: 'hip', text: 'Toh. Naam batao. Aur sambhal ke, main pehli line pe hi sabse zyada log kaat deti hoon.',
      choices: [
        { text: 'Naam mein kya rakha hai, bhabhi ji?', vibe: -1, to: 'a1b' },
        { text: '{player}. Aur aap Mallika ji. Baahar board pe padha.', vibe: 1, to: 'a1a' },
        { text: 'Log mujhe pyaar se Tiger bulaate hain.', vibe: -2, to: 'a1c' }] },
    a1a: { who: 'manjari', mood: 'warm', text: 'Kisi ne toh padha. Do foot ke akshar hain, phir bhi sab "bhabhi" pe atak jaate hain.', to: 'q2' },
    a1b: { who: 'manjari', mood: 'unimpressed', text: 'Naam mein GST number rakha hai. Aur main tumhari bhabhi kab bani? Shaadi mein bulaya bhi nahi.', to: 'q2' },
    a1c: { who: 'manjari', mood: 'unimpressed', pose: 'fold', text: 'Kaun log? Vet?', to: 'q2' },
    q2: { who: 'manjari', mood: 'amused', pose: 'hip', text: 'Haath mein ring hai. Utaarna bhool gaye, ya himmat hai?',
      choices: [
        { text: 'Himmat hai. Shaadi ko chhihattar din hue hain. Taareef karta hoon, jhooth nahi.', vibe: 1, to: 'a2a' },
        { text: 'Yeh? Yeh toh fitness band hai.', vibe: -2, to: 'a2b' },
        { text: 'Biwi mujhe samajhti nahi hai.', vibe: -1, to: 'a2c' }] },
    a2a: { who: 'manjari', mood: 'warm', text: 'Chhihattar din! Tum toh abhi warranty mein ho.', to: 'q3' },
    a2b: { who: 'manjari', mood: 'unimpressed', pose: 'point', text: 'Achha? Kadam gin raha hai? Darwaze tak barah hain.', to: 'q3' },
    a2c: { who: 'manjari', mood: 'unimpressed', pose: 'fold', text: 'Samajhti hogi. Tabhi toh tum baahar ho.', to: 'q3' },
    q3: { who: 'manjari', mood: 'amused', pose: 'hip', text: 'Yeh laal saree kaisi lag rahi hai? Aaram se socho. Is sawaal ne bade bade giraaye hain.',
      choices: [
        { text: 'Aag laga di, bhabhi ji. Aag!', vibe: -1, to: 'a3b' },
        { text: 'EMI pe milti hai kya?', vibe: 0, to: 'a3c' },
        { text: 'Saree achhi hai. Par log seedhe khade aapko dekh ke hote hain, saree ko nahi.', vibe: 1, to: 'a3a' }] },
    a3a: { who: 'manjari', mood: 'warm', pose: 'laugh', text: 'Hmm. Yeh line ghar se likh ke laaye the, ya yahin bani? ...Mat batao. Achhi thi.', to: 'q4' },
    a3b: { who: 'manjari', mood: 'unimpressed', pose: 'point', text: 'Fire extinguisher tumhare peeche hai. Pehle khud pe use karo.', to: 'q4' },
    a3c: { who: 'manjari', mood: 'amused', pose: 'laugh', text: 'Ha! Gareeb ho, par imaandaar ho. Market mein dono ki kami hai.', to: 'q4' },
    q4: { who: 'manjari', mood: 'serious', text: 'Ab sach bolo. Gyarah aadmi aaye kyunki unhe main chahiye thi. Tumhe kya chahiye?',
      choices: [
        { text: 'Bas aapki ek smile.', vibe: -1, to: 'a4b' },
        { text: 'Laal bahi. Raghu ka teen raat ka paisa usme likha hai. Aap na bolengi toh main chala jaunga.', vibe: 2, to: 'a4a' },
        { text: 'Jhilmil mein free entry.', vibe: 0, to: 'a4c' }] },
    a4a: { who: 'manjari', mood: 'surprised', text: 'Pehla aadmi jisne "na" ka option khud diya.', act: 'judge' },
    a4b: { who: 'manjari', mood: 'unimpressed', text: 'Le li? Badhai ho. Agla.', act: 'judge' },
    a4c: { who: 'manjari', mood: 'amused', text: 'Sapne budget mein hain. Achhi baat hai.', act: 'judge' },
    fail: { who: 'manjari', mood: 'amused', pose: 'point', text: ['Suno. Phool achhe the. Tum... theek ho. Theek se mera kaam nahi chalta.', 'Ek chai peeyo, thoda sach peeyo, phir aana. Genda main rakh rahi hoon.'], act: 'fail' },
    cringe: { who: 'manjari', mood: 'unimpressed', pose: 'point', text: ['Bas. Meeting over. Itni cringe toh meri saas ke WhatsApp mein bhi nahi hoti.', 'Baahar jao, hawa khao, naya aadmi banke aao. Genda yahin rahega.'], act: 'fail' },
    deal: { who: 'manjari', mood: 'serious', pose: 'hip', text: ['Laal bahi. Pata hai usme likhawat kiski hai? Meri.', 'Chhe saal maine Jhilmil ka hisaab rakha. Raat ke do baje tak. Muft. Phir ek din mera chaalis taka "family matter" ho gaya.'],
      choices: [{ text: 'Aur Raghu jaise logon ka naam?', to: 'names' }, { text: 'Matlab bahi aapko bhi chahiye.', to: 'plan' }] },
    names: { who: 'manjari', mood: 'serious', text: 'Main likhti gayi, Lovely kaat-ta gaya. Bahi mein dono dikhte hain. Isiliye woh usse tijori se zyada sambhaalta hai.', to: 'plan' },
    plan: { who: 'manjari', mood: 'amused', pose: 'hip', text: ['Teen hafte se dhoondh rahi hoon koi jise light board chalana aata ho. Raghu ko kisne bola tha ki tumhe bheje?', 'Phool sirf interview tha, {player}.'],
      choices: [{ text: 'Toh main hire hua, ya phas gaya?', to: 'terms' }, { text: 'Aapse chess kabhi nahi khelunga.', to: 'terms' }] },
    terms: { who: 'manjari', mood: 'warm', pose: 'take', text: ['Dono. Yeh office ki chaabi. Lovely ne taala badla, chaabi wala nahi badla.', 'Peeche ke darwaze pe Titu hai. Usse bolna, "Mallika ji ne nimbu ka achaar bheja hai." Nimbu. Aam nahi.', 'Light board stage ke baayein hai. Andhera karoge toh office wala guard wahan bhaagega. Chaudah second.'], to: 'promise' },
    promise: { who: 'manjari', mood: 'serious', text: 'Bahi seedha mere paas aayegi. Kisi aur ke paas nahi. Agar pakde gaye, toh main tumhe nahi jaanti. Bahut khoobsurat tareeke se nahi jaanti.', act: 'key' },
  },
  manjariWait: { start: { who: 'manjari', mood: 'amused', pose: 'hip', text: 'Bahi yahan nahi hai, {player}. Main yahan hoon. Bahi Jhilmil mein hai. Nimbu ka achaar, yaad hai na?' } },

  // ---------- 5. The club ----------
  titu: {
    start: { who: 'titu', pose: 'fold', text: 'Ruko. Staff entry hai. Kya kaam?',
      choices: [{ text: 'Pizza delivery.', to: 'pizza' }, { text: 'Mallika ji ne aam ka achaar bheja hai.', to: 'aam' }, { text: 'Mallika ji ne nimbu ka achaar bheja hai.', to: 'nimbu' }] },
    pizza: { who: 'titu', text: 'Pizza kahan hai?', to: 'pizza2' },
    pizza2: { who: 'player', text: '...Raaste mein thand zyada thi. Kha liya.', to: 'no' },
    aam: { who: 'titu', text: 'Aam? Aam se mujhe pimple hota hai, aur madam ko yeh pata hai. Tum kaun ho be?', to: 'no' },
    no: { who: 'titu', text: 'Chalo, side ho. Yaad aaye toh wapas aana.' },
    nimbu: { who: 'titu', text: ['Nimbu! Madam yaad rakhti hain. Jao, jaldi.', 'Aur maine tumhe nahi dekha. Waise bhi mujhe kabhi kuch nahi dikhta. Isiliye guard hoon.'], act: 'enter' },
  },
  tituLater: { start: { who: 'titu', text: 'Phir se? Achaar khatam nahi hua, mera sabr ho gaya. Jao, jaldi.', act: 'enter' } },
  caughtGuard: { start: { who: 'titu', pose: 'point', text: 'Pakde gaye? Maine bola tha "chupke se". Tum toh baraat leke ghus gaye. Saans lo, phir try karo.' } },
  caughtLovely: { start: { who: 'lovely', pose: 'point', text: 'Oye! Yeh kaun hai? Guest list mein nahi, waiter ki dress mein nahi. Baahar pheko, aur parking ka paisa lena!' } },
  bahi: { start: { who: 'player', text: ['Laal bahi. "Raghu Pal, teen raat." Aur upar se laal line. Kaat diya.', 'Uske neeche paanch naam aur. Sab kate hue... Pehle nikalta hoon.'], act: 'gotBahi' } },
  mothCall: { start: { who: 'moth', text: ['{player}. Suna hai bahi tere paas hai. Mat pooch kaise.', 'Devyani ma\'am ke log cash denge. Chhe hazaar. Main market ke kone pe khada hoon.'] , to: 'think' },
    think: { who: 'player', text: 'Mallika ji ko zubaan di hai. Aur EMI ko signature.' } },

  // ---------- 6. The choice ----------
  deliver: {
    start: { who: 'manjari', mood: 'surprised', pose: 'take', text: 'Laaye?', to: 'read' },
    read: { who: 'manjari', mood: 'warm', pose: 'read', text: ['Meri likhawat. Dekho, saat main aise hi banati hoon, naak upar karke.', 'Yeh Raghu ka lifafa. Teen raat, overtime ke saath. Baaki paanch ko main khud phone karungi. Aur yeh tumhara. Pachees sau.'],
      choices: [{ text: 'Agle hafte bhi genda laaun?', to: 'genda' }, { text: 'Lovely poochega toh?', to: 'lovely' }] },
    genda: { who: 'manjari', mood: 'amused', pose: 'laugh', text: 'Lana. Par do guldaste lena. Ek yahan, ek ghar pe. Jo chhihattar din se tumhe jhel rahi hai, pehla haq uska hai.', to: 'end' },
    lovely: { who: 'manjari', mood: 'amused', pose: 'laugh', text: 'Pooch chuka hai. "Bhabhi, bahi kahan hai?" Maine likha: "Beta, woh toh family matter hai."', to: 'end' },
    end: { who: 'manjari', mood: 'warm', pose: 'hip', text: 'Achha kaam kiya, {player}. Aur haan. Agli baar pehle hi sach bol dena. Tumpe suit karta hai.', act: 'done:kept' },
  },
  sell: {
    start: { who: 'moth', text: 'Gin le, poore chhe hazaar. Tujhe pata hai tu kya bech raha hai?',
      choices: [{ text: 'EMI ka ek tukda.', to: 'sold' }, { text: 'Ruk. Nahi bechna.', to: 'no' }] },
    no: { who: 'moth', text: 'Achha hai. Main bhi kabhi aise hi ruk jaata tha. Jaa.' },
    sold: { who: 'moth', text: 'Pehla tukda sabse aasaan hota hai. Mujhe bhi yahi bola tha kisi ne.', to: 'message' },
    message: { who: 'manjari', mood: 'serious', text: 'Voice note: "Genda sookh gaya, {player}. Aur main bhoolti nahi."', act: 'done:sold' },
  },
  manjariKept: { start: { who: 'manjari', mood: 'warm', pose: 'hip', text: 'Aao {player}. Aaj koi chori nahi, sirf chai. ...Achha, shaayad chhoti si chori.' } },
  manjariSold: { start: { who: 'manjari', mood: 'unimpressed', pose: 'fold', text: 'Boutique band hai. Tumhare liye. Board pe naam padhna seekh gaye the, ab yeh bhi padh lo.' , act: 'leave' } },
};

/** Shouted over the club music while sneaking. */
export const BARKS = {
  dark: ['Light gayi! Board dekho, board!', 'Arre DJ! Bijli ka bill bhara tha?'],
  lovely: ['Light kaun chala raha hai? Meri shaadi ki video se bhi ganda lag raha hai!', 'Paneer tikka kisne order kiya tha? Usse mere paise se kaato!'],
  spot: ['Oye, tu kaun?', 'Hero, zara idhar aana.'],
};
