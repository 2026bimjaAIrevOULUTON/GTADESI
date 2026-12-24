// The crime ending and the marriage ending are decided separately, so there are sixteen pairs.
// Both lists are checked from top to bottom, and the first match wins.
export const CRIME_ENDINGS = [
  { id: 'guest', title: 'Guest', when: { min: { udhaar: 6 }, not: ['asked_help'] }, how: 'Udhaar is 6 or more and Arush never asked anybody for help.',
    text: 'He gets as far as the tea stall. Raghu holds his head and does the commentary so that he stays awake. He lives. The first form filled in at the hospital has the word "guest" on it, and it takes Sukriti a year to have it corrected. The final shot is the correction.' },
  { id: 'on_record', title: 'On Record', when: { all: ['final_testify'] }, how: 'He testifies.',
    text: 'Arush says it in court: what he carried, what he signed or did not, whom he introduced. He serves eighteen months and loses the circuit. Dinesh Rawat\'s family gets a corrected certificate. Kusum meets him at the gate with a written contract for one school concert, and he reads the small print aloud.' },
  { id: 'house_account', title: 'House Account', when: { all: ['final_throne'] }, how: 'He takes the chair.',
    text: 'He is good at it. He pays on time and he remembers names. One morning a nervous technician asks what to write on a form, and he answers in Devyani Saran\'s exact sentence, in his father\'s voice. The EMI on the penthouse is due on the seventh. It always will be.' },
  { id: 'independent', title: 'Independent', when: {}, how: 'He walks away with the crew.',
    text: 'The crossed-out crew starts a cooperative. The first rule is that everybody\'s name goes on the van. Orbit reopens in Gurugram as something with a softer logo. In the last scene its new manager phones to ask for a quote, and the whole van goes quiet.' },
];

export const MARRIAGE_ENDINGS = [
  { id: 'ek_ghar', title: 'Ek Ghar', trust: 4, answer: 'want_ek_ghar', how: 'Both choose "Ek ghar", and both trust scores are 4 or more.',
    text: 'Just the two of them, chosen this time and not assumed. The envelope stays on the fridge with every rule crossed out except "sach, breakfast pe".' },
  { id: 'khuli_khidki', title: 'Khuli Khidki', trust: 4, answer: 'want_khuli_khidki', how: 'Both choose "Khuli khidki", both trust scores are 4 or more, and the marriage was opened in season 4.', needs: 'open_marriage',
    text: 'Together, and open, with new rules in both handwritings. The first is the shortest: "Pehle hum." Mahira sends a fourth cup.' },
  { id: 'do_chaabi', title: 'Do Chaabi', trust: -99, answer: 'want_do_chaabi', either: true, how: 'Either chooses "Do chaabi".',
    text: 'Two homes, two keys, no villain. He fixes her studio lights once a year and she pretends they were broken. When he leaves, she records the sound of the lift.' },
  { id: 'chai_baaki', title: 'Chai Baaki', trust: -99, how: 'Any other combination.',
    text: 'Not yet. He lives at his mother\'s and takes the first metro to Sector 76 every Sunday with four cutting chais. Some Sundays she comes down. The last shot is a Sunday.' },
];

export const FINAL_IMAGE = 'All sixteen pairs end on the same shot: Tower E from the market in the evening, one yellow kitchen window. Who is in it, and whether it is lit, tells you which story you played. Under it, the credits run with every fictional worker\'s full name and job.';
