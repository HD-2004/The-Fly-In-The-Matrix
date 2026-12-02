// Dữ liệu thuần: 8 trang sổ trực của Tuấn. Không có trạng thái (Req 3.8).
// n: số trang 1..8, s: cssText (nét chữ nghiêng và giãn dần, Req 3.2), t: nội dung có \n.
// Dòng đầu mỗi trang là tiêu đề "Night N – HH:MM" (Req 3.20–3.23).
export const NOTEBOOK_PAGES = [
  {
    n: 1,
    s: 'font-size:1em',
    t: 'Night 1 – 00:40\nThe night shift pays three times the day shift. The museum is empty. I like it that way.\nIn the desk drawer there are scraps of half-burnt paper, logs from the guards before me. I could read a few lines: this building used to be the Institute of Neurological Research.\nWhy burn them? Maybe whoever got out burned their logs before leaving.\nThe boss said: if you see anything strange, report it right away through the system.',
  },
  {
    n: 2,
    s: 'font-size:1em;transform:rotate(-0.6deg)',
    t: 'Night 1 – 02:15\nA white arm stuck out of the bushes by the gate. The gate light keeps flickering.\nI reported it. They said my eyes were playing tricks.',
  },
  {
    n: 3,
    s: 'font-size:1.05em;transform:rotate(1.2deg);letter-spacing:1px',
    t: 'Night 1 – 04:30\nThe technician says the fly brain in the system is a real fly brain.\nThey copied every neuron, about 140,000 of them, and ran it on a computer.\nHe laughed. I did not.',
  },
  {
    n: 4,
    s: 'font-size:1.08em;transform:rotate(-1.5deg);letter-spacing:1.5px',
    t: 'Night 2 – 01:10\nIn the basement there is a filing cabinet with a broken lock. The cover reads: PROJECT COMPOUND EYE.\nThey implanted copies of the fly brain into people to make "gatekeepers": no sleep, no fear, never missing a single movement.\nWhat were they trying to make? A new kind of human? Or robots made of flesh?',
  },
  {
    n: 5,
    s: 'font-size:1.15em;transform:rotate(-2deg);letter-spacing:2px',
    t: 'Night 2 – 03:50\nSubject file number 9. Skin hardened, glossy like wax.\nThe attached photo is the axe-holding statue in the wax room. It is him. It is still him.\nWatch very closely. THEY ARE WATCHING YOU.',
  },
  {
    n: 6,
    s: 'font-size:1.2em;transform:rotate(2.3deg);letter-spacing:2.3px',
    t: 'Night 3 – 01:30\nThe people in the paintings in the gallery are trying to speak. Their lips move, but no sound comes out.\nI think I understand now. They are restless souls who died in anguish, choking on it, so they keep trying to speak and cannot.\nThe old folks say those who die wrongly must find someone to take their place before they can be reborn.\nBut these are vengeful spirits. They can never leave this museum. Anyone pulled in just becomes one more painting.',
  },
  {
    n: 7,
    s: 'font-size:1.25em;transform:rotate(-2.6deg);letter-spacing:2.6px',
    t: 'Night 3 – 03:20\nThe 5 fly brain charges are the last 5 fly brain copies of the project.\nEach time I press the red button, one copy wakes up and learns how I see.\nOnce it is on, it cannot be turned off. The project is not finished.\nThe Institute does not hire guards. It recruits subjects. Whoever lasts 3 nights gets paid and leaves.\nLeaves for where?',
  },
  {
    n: 8,
    s: 'font-size:1.3em;transform:rotate(3deg);letter-spacing:3px;font-weight:bold',
    t: 'Night 3 – 05:10\ndon\'t report false alarms. the system will freeze.\nand they know when you cannot look.\non the third night, there is a fifth camera.\nbehind you',
  },
];
