/**
 * The Blackthorn Affair — interactive murder mystery
 */

const STORAGE_KEY = "blackthorn_save_v1";

const SUSPECTS = [
  { id: "vera", name: "Vera Caldwell", role: "Literary editor — owed years of unpaid royalties" },
  { id: "owen", name: "Dr. Owen Hale", role: "Retreat physician — treated Elias for insomnia" },
  { id: "juno", name: "Juno Reyes", role: "Debut novelist — once Elias's protégé" },
  { id: "margot", name: "Margot Blackthorn", role: "Manor heiress — her mother's past haunts these halls" },
  { id: "silas", name: "Silas Penn", role: "Groundskeeper — knows every creaking floorboard" },
];

const STAKES_MESSAGES = {
  3: "The storm severs the phone line. You are truly alone with your suspects.",
  5: "A scream from the east wing — someone has tampered with the crime scene.",
  7: "Smoke curls under the library door. Someone is burning evidence.",
  9: "Footsteps in the attic. The killer is still moving through the house.",
};

const initialState = () => ({
  scene: "prologue",
  stakes: 1,
  clues: [],
  flags: {},
  suspicion: { vera: 0, owen: 0, juno: 0, margot: 0, silas: 0 },
  chapter: "Prologue",
  chapterMark: "I",
  ended: false,
});

function getState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...initialState(), ...JSON.parse(raw) };
  } catch (_) {}
  return initialState();
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {}
}

function addClue(state, id, text) {
  if (!state.clues.find((c) => c.id === id)) {
    state.clues.push({ id, text });
  }
}

function setFlag(state, flag) {
  state.flags[flag] = true;
}

function raiseStakes(state, amount = 1) {
  const prev = state.stakes;
  state.stakes = Math.min(10, state.stakes + amount);
  return state.stakes > prev && STAKES_MESSAGES[state.stakes];
}

function renderSuspects() {
  const list = document.getElementById("suspect-list");
  list.innerHTML = SUSPECTS.map(
    (s) => `<li><strong>${s.name}</strong>${s.role}</li>`
  ).join("");
}

function renderClues(state, highlightId) {
  const list = document.getElementById("clue-list");
  if (state.clues.length === 0) {
    list.innerHTML = "<li>No evidence yet. Explore before you accuse.</li>";
    return;
  }
  list.innerHTML = state.clues
    .map(
      (c) =>
        `<li class="${c.id === highlightId ? "new-clue" : ""}">${c.text}</li>`
    )
    .join("");
}

function updateHud(state) {
  document.getElementById("chapter-label").textContent = state.chapter;
  document.getElementById("chapter-mark").textContent = state.chapterMark;
  const fill = document.getElementById("stakes-fill");
  fill.style.width = `${state.stakes * 10}%`;
  const bar = fill.parentElement;
  bar.setAttribute("aria-valuenow", state.stakes);
  bar.dataset.critical = state.stakes >= 8 ? "true" : "false";
}

function setJournalHint(text) {
  document.getElementById("journal-hint").textContent = text;
}

function showStakesModal(message) {
  return new Promise((resolve) => {
    const modal = document.getElementById("stakes-modal");
    document.getElementById("stakes-alert").textContent = message;
    modal.showModal();
    const btn = document.getElementById("stakes-continue");
    const handler = () => {
      btn.removeEventListener("click", handler);
      modal.close();
      resolve();
    };
    btn.addEventListener("click", handler);
  });
}

function formatParagraphs(html) {
  return html;
}

function endingTier(state) {
  const score = [
    state.flags.knowsOwenMotive,
    state.flags.knowsStaging || state.flags.knowsDigitalis,
    state.flags.knowsBurnedEvidence || state.flags.sawOwenSteal,
    state.flags.knowsSiblings || state.flags.knowsVeraAttacked,
  ].filter(Boolean).length;
  if (score >= 3) return "perfect";
  if (score >= 2) return "good";
  return "partial";
}

async function renderScene(state, lastClueId) {
  const scene = SCENES[state.scene];
  if (!scene) return;

  if (state.scene.startsWith("ending_")) {
    state.ended = true;
  }

  const panel = document.getElementById("story-panel");
  panel.classList.remove("ending-win", "ending-lose");
  panel.classList.add("is-transitioning");

  await new Promise((r) => setTimeout(r, 200));

  if (scene.chapter) state.chapter = scene.chapter;
  if (scene.chapterMark) state.chapterMark = scene.chapterMark;

  const body = document.getElementById("story-body");
  body.innerHTML = formatParagraphs(scene.text(state));

  if (state.scene === "ending_evaluate") {
    const tier = endingTier(state);
    panel.classList.add(tier === "partial" ? "ending-lose" : "ending-win");
  } else if (scene.endingClass) {
    panel.classList.add(scene.endingClass);
  }

  const choicesEl = document.getElementById("choices");
  choicesEl.innerHTML = "";

  if (state.ended) {
    document.getElementById("restart-btn").hidden = false;
    panel.classList.remove("is-transitioning");
    panel.classList.add(scene.endingClass || "");
    updateHud(state);
    renderClues(state, lastClueId);
    saveState(state);
    return;
  }

  const choices = scene.choices(state);
  choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "choice-btn";
    btn.disabled = choice.disabled?.(state) ?? false;
    btn.innerHTML = choice.tag
      ? `<span class="choice-tag">${choice.tag}</span>${choice.label}`
      : choice.label;
    btn.addEventListener("click", () => goToChoice(state, choice));
    choicesEl.appendChild(btn);
  });

  panel.classList.remove("is-transitioning");
  updateHud(state);
  renderClues(state, lastClueId);
  setJournalHint(scene.journalHint?.(state) || "Choices you make will sharpen—or mislead—your instincts.");
  saveState(state);
}

async function goToChoice(state, choice) {
  let newClueId = null;
  if (choice.clue) {
    addClue(state, choice.clue.id, choice.clue.text);
    newClueId = choice.clue.id;
  }
  if (choice.flag) setFlag(state, choice.flag);
  if (choice.suspicion) {
    Object.entries(choice.suspicion).forEach(([k, v]) => {
      state.suspicion[k] = (state.suspicion[k] || 0) + v;
    });
  }
  if (choice.onSelect) choice.onSelect(state);

  const stakesMsg = choice.raiseStakes ? raiseStakes(state, choice.raiseStakes) : null;

  state.scene = choice.next;
  if (choice.ended) state.ended = true;

  saveState(state);
  await renderScene(state, newClueId);

  if (stakesMsg) await showStakesModal(stakesMsg);
}

const SCENES = {
  prologue: {
    chapter: "Prologue",
    chapterMark: "I",
    text: () => `
      <p class="drop-cap">Rain needles the windscreen as your car climbs the last bend toward Blackthorn Manor. The invitation had arrived on cream stock, Margot Blackthorn's signature pressed deep into the paper: a weekend retreat for writers who still believe in plot.</p>
      <p>Inside, candlelight catches gilt spines in the library. Five guests, one host, and Elias Marsh—mystery's reigning king—holding court by the fire with a manuscript box locked under his arm.</p>
      <p class="dialogue">"Tomorrow the world learns how I die," Elias says, smiling as if death were a royalty check. "Tonight, you lot get the privilege of guessing who I'd cast as killer."</p>
      <p>Vera Caldwell laughs too loudly. Dr. Owen Hale refills wine without meeting anyone's eyes. Juno Reyes stares at the box like it owes her rent. Silas Penn stands in the doorway, boots still shining with mud from the garden path.</p>
      <p>By midnight the storm will trap you all here. By dawn, one of these people will deserve a verdict.</p>
    `,
    choices: () => [
      {
        tag: "Observe",
        label: "Watch the room during dinner — who avoids Elias, who courts him?",
        next: "dinner",
        flag: "watchedDinner",
        raiseStakes: 1,
        onSelect: (s) => {
          addClue(s, "dinner-obs", "At dinner, Vera never touched her wine after Elias toasted her \"loyalty.\" Owen left twice for his medical bag. Juno and Margot argued in whispers about \"the Harrow manuscript.\"");
        },
      },
      {
        tag: "Explore",
        label: "Slip away to the library before anyone notices — study the room where Elias keeps his secrets",
        next: "library_early",
        flag: "earlyLibrary",
        raiseStakes: 1,
        onSelect: (s) => {
          addClue(s, "library-layout", "The library has two entrances: the main oak door (bolted from inside tonight) and a servants' passage behind the false bookshelf. Mud stains the carpet near the passage.");
        },
      },
      {
        tag: "Social",
        label: "Share a cigarette with Silas on the terrace — groundskeepers hear everything",
        next: "silas_terrace",
        flag: "silasTalk",
        onSelect: (s) => {
          addClue(s, "silas-warning", "Silas muttered: \"Don't trust the doctor's sleep tonic. Mr. Marsh threw it in the fire last week and nearly took the curtains with it.\"");
        },
      },
    ],
  },

  dinner: {
    chapter: "Act I — The Last Toast",
    chapterMark: "II",
    text: () => `
      <p>Dinner ends with Elias proposing a game: each guest must read a page from his unfinished novel and name the killer. Juno refuses—her hands shaking. Margot reads with cold precision. When Vera's turn comes, Elias whispers something that drains the color from her face.</p>
      <p>At eleven, Elias retreats to the library alone. "Lock me in," he tells Margot. "Authenticity demands it."</p>
      <p>An hour later, you hear nothing from behind the door.</p>
    `,
    choices: () => [
      {
        tag: "Investigate",
        label: "Knock, then force the door when there is no answer",
        next: "discovery",
        raiseStakes: 2,
      },
    ],
  },

  library_early: {
    chapter: "Act I — The Locked Room",
    chapterMark: "II",
    text: (s) => `
      <p>The library smells of leather and bitter almonds—sharp, almost chemical. Elias's desk holds a typed note: <em>IF I AM FOUND DEAD, DO NOT BELIEVE THE OBVIOUS POISONER.</em> It is signed with tomorrow's date.</p>
      <p>You pocket the thought just as footsteps approach. Someone has seen you here.</p>
      ${s.flags.silasTalk ? '<p class="clue-reveal">Silas was right about the sleep tonic. A crystal vial in the desk drawer is labeled digitalis—not cyanide.</p>' : ""}
    `,
    choices: () => [
      {
        tag: "Continue",
        label: "Return to the dining hall before you're missed",
        next: "dinner",
        clue: {
          id: "fake-note",
          text: "Elias left a preemptive note dated tomorrow—he expected to be found dead, or wanted others to think so.",
        },
        flag: "knowsFakeNote",
        onSelect: (s) => setFlag(s, "knowsDigitalis"),
      },
    ],
  },

  silas_terrace: {
    chapter: "Act I — Mud on the Sill",
    chapterMark: "II",
    text: () => `
      <p>Silas points his cigarette toward the library windows. "Boot prints on the sill at ten-forty. Size eleven. Not mine—mine are tens, and I don't climb."</p>
      <p>Lightning bleaches the garden. For an instant you see a figure cross the lawn toward the servants' passage.</p>
    `,
    choices: () => [
      {
        tag: "Act",
        label: "Rush inside to warn Elias",
        next: "discovery",
        clue: {
          id: "boot-prints",
          text: "Fresh size-eleven boot prints on the library sill at 10:40 PM. Silas wears size ten.",
        },
        raiseStakes: 2,
      },
    ],
  },

  discovery: {
    chapter: "Act II — Body in the Library",
    chapterMark: "III",
    text: () => `
      <p class="drop-cap">The bolt yields. Elias Marsh slumps in his chair, lips faintly blue, a crystal glass overturned at his elbow. The room reeks of bitter almonds—everyone will whisper <em>cyanide</em>.</p>
      <p>But the hearth still holds a charred label: <strong>Digitalis tincture — Dr. Hale</strong>. Someone wanted this to read like poisoner's theatre.</p>
      <p class="dialogue">"Don't touch anything," Owen says, arriving too quickly, medical bag already open. His voice is steady. His pupils are not.</p>
      <p>Margot orders the doors sealed. Vera begins to cry with the dry precision of rehearsal. Juno stands frozen, a torn manuscript page clutched in her fist.</p>
    `,
    choices: () => [
      {
        tag: "Examine",
        label: 'Search the desk before Owen can "treat" the scene',
        next: "desk_search",
        suspicion: { owen: 1 },
      },
      {
        tag: "Examine",
        label: "Study the body and glass — time of death, residue, staging",
        next: "body_exam",
        flag: "examinedBody",
      },
      {
        tag: "Examine",
        label: "Inspect the servants' passage and the mud trail",
        next: "passage_search",
        flag: "examinedPassage",
      },
    ],
    journalHint: () => "Three paths, three truths. The killer hoped you'd smell almonds and stop thinking.",
  },

  desk_search: {
    chapter: "Act II — The Manuscript",
    chapterMark: "III",
    text: () => `
      <p>Hidden in the desk: a contract transferring Juno's novel <em>The Locked Attic</em> to Elias's publisher, signed yesterday. A letter from Vera's bank threatening foreclosure unless Elias repays "consulting fees." And tucked beneath them, Owen's medical notes on Elias—plus a photocopy of a woman's chart in the margins.</p>
      <p class="clue-reveal twist">The chart name is redacted, but the diagnosis matches a scandal from five years ago: the real-life death that inspired Elias's bestseller <em>The Widow of Harrow Lane</em>—and ruined Margot's mother.</p>
    `,
    choices: () => [
      {
        tag: "Next",
        label: "Confront the household in the drawing room",
        next: "drawing_room",
        clue: {
          id: "owen-chart",
          text: "Owen kept a patient's chart in Elias's file—the same rare heart condition fictionalized in The Widow of Harrow Lane.",
        },
        flag: "knowsChart",
        raiseStakes: 1,
      },
    ],
  },

  body_exam: {
    chapter: "Act II — Bitter Theatre",
    chapterMark: "III",
    text: () => `
      <p>The glass holds wine, not water. Elias's fingernails show bruising consistent with struggle—not instant collapse. A bruise on his wrist matches a grip from someone left-handed.</p>
      <p>On the floor: a shattered scent diffuser, almond oil pooling—enough to fake cyanide to any panicked guest. Juno gasps when she sees it. "That was mine. It fell during our argument at six."</p>
    `,
    choices: () => [
      {
        tag: "Next",
        label: "Confront the household in the drawing room",
        next: "drawing_room",
        clue: {
          id: "almond-staging",
          text: "Almond scent diffuser shattered at scene—cyanide smell may be misdirection. Bruise on Elias's wrist: left-handed attacker.",
        },
        flag: "knowsStaging",
        suspicion: { juno: -1, owen: 1 },
        raiseStakes: 1,
      },
    ],
  },

  passage_search: {
    chapter: "Act II — The Servants' Way",
    chapterMark: "III",
    text: () => `
      <p>Mud streaks the passage carpet—fresh. A dropped cufflink bears the Blackthorn crest: Margot's family crest, but engraved with initials <strong>M.B.</strong> on the reverse—her mother's, not hers.</p>
      <p>Silas finds you here. "I brought brandy through this door at ten-fifty," he whispers. "Mr. Marsh was alive. He laughed at something on the page. Whoever killed him did it after I left—and before the bolt was thrown from inside."</p>
    `,
    choices: () => [
      {
        tag: "Next",
        label: "Confront the household in the drawing room",
        next: "drawing_room",
        clue: {
          id: "timeline-silas",
          text: "Silas served Elias alive at 10:50 PM via servants' passage. Death occurred after, while the room appeared locked from within.",
        },
        flag: "knowsTimeline",
        suspicion: { margot: 1, silas: -1 },
        raiseStakes: 1,
      },
    ],
  },

  drawing_room: {
    chapter: "Act III — Accusations & Alibis",
    chapterMark: "IV",
    text: (s) => `
      <p>Candles gutter in the drawing room. Five suspects, one dead king of crime. You lay out what you know—or what you dare admit.</p>
      <p class="dialogue">Vera: "I was on a call with my publisher at ten-thirty." But the manor's phone log, when you demand it, shows no outbound call.</p>
      <p class="dialogue">Owen: "I was in my room mixing sedatives for Juno's migraines." Convenient—and unverifiable.</p>
      <p class="dialogue">Juno: "Elias stole my book. I'd rather see him ruined in court than dead."</p>
      <p class="dialogue">Margot: "My mother died because he sold her secrets as fiction. I hated him. I did not kill him."</p>
      <p class="dialogue">Silas: "I serve the house. I saw what I saw."</p>
      ${s.flags.knowsFakeNote ? '<p class="clue-reveal twist">You produce the note dated tomorrow. Vera\'s breath catches. "He was planning a stunt," she admits. "A fake death for publicity. Someone made it real."</p>' : ""}
    `,
    choices: (s) => [
      {
        tag: "Press",
        label: "Break Vera's alibi — demand why she lied about the phone call",
        next: "vera_pressed",
        suspicion: { vera: 2 },
      },
      {
        tag: "Press",
        label: "Challenge Owen on the digitalis and the patient chart",
        next: "owen_pressed",
        disabled: (st) => !st.flags.knowsChart && !st.flags.knowsDigitalis,
        suspicion: { owen: 2 },
      },
      {
        tag: "Press",
        label: "Ask Margot about her mother's cufflink in the passage",
        next: "margot_pressed",
        disabled: (st) => !st.flags.knowsTimeline,
        suspicion: { margot: 2 },
      },
    ],
    journalHint: () => "Someone in this room is protecting someone else. Find the bond before the fire starts.",
  },

  vera_pressed: {
    chapter: "Act III — Sister's Keeper",
    chapterMark: "IV",
    text: () => `
      <p>Vera's composure cracks. "I wasn't calling my publisher. I was in the east wing with—" She stops. Owen steps forward, jaw tight.</p>
      <p class="dialogue">"Vera is my sister," Owen says. "We hid it because Elias loved leverage. She was retrieving the manuscript pages he stole from Juno—not killing him."</p>
      <p class="clue-reveal twist">Twist: Vera's lie was cover for theft, not murder. But Owen knew exactly where she'd been—and when.</p>
    `,
    choices: () => [
      {
        tag: "Record",
        label: "Add this to your case file and keep pressing",
        next: "power_cut",
        clue: {
          id: "vera-owen-siblings",
          text: "Vera and Owen are siblings. Vera's false alibi covered retrieving stolen manuscript pages, not murder.",
        },
        flag: "knowsSiblings",
        suspicion: { vera: -1, owen: 1 },
        raiseStakes: 2,
      },
    ],
  },

  owen_pressed: {
    chapter: "Act III — The Physician's Rage",
    chapterMark: "IV",
    text: () => `
      <p>Owen's medical bag clicks open. Inside: digitalis vials, sedatives, and a wedding photograph—his wife, dead five years, the same face the tabloids circled after <em>The Widow of Harrow Lane</em>.</p>
      <p class="dialogue">"Elias used her autopsy report as 'research,'" Owen says quietly. "He signed my name on the death certificate in fiction. My practice never recovered."</p>
      <p>He does not confess. He does not need to—not yet. But his left hand bears a fresh scratch.</p>
    `,
    choices: () => [
      {
        tag: "Record",
        label: "Note the motive and wait for the killer's next move",
        next: "power_cut",
        clue: {
          id: "owen-motive",
          text: "Owen's wife died after Elias exploited her medical records in The Widow of Harrow Lane. Owen is left-handed. Fresh scratch on his hand.",
        },
        flag: "knowsOwenMotive",
        suspicion: { owen: 3 },
        raiseStakes: 2,
      },
    ],
  },

  margot_pressed: {
    chapter: "Act III — The Harrow Secret",
    chapterMark: "IV",
    text: () => `
      <p>Margot produces a knife from her sleeve—everyone flinches—but sets it on the table. "For blackmail, not murder. Elias had letters proving my mother was alive in Switzerland. He wanted the manor."</p>
      <p class="clue-reveal twist">Twist: Margot had means and hatred, but Silas's timeline clears her if you believe him. The cufflink was planted—or dropped in panic years ago and kicked into the passage tonight.</p>
    `,
    choices: () => [
      {
        tag: "Record",
        label: "File the blackmail angle and watch Owen's reaction",
        next: "power_cut",
        clue: {
          id: "margot-blackmail",
          text: "Margot carried a knife for blackmail over her mother's survival—not necessarily murder. Motive: Elias wanted the manor.",
        },
        flag: "knowsMargotBlackmail",
        suspicion: { margot: -1, owen: 1 },
        raiseStakes: 2,
      },
    ],
  },

  power_cut: {
    chapter: "Act IV — Dark House",
    chapterMark: "V",
    text: () => `
      <p class="drop-cap">The lights die. Somewhere in the library, pages burn—Juno screams. You run toward orange flicker under the door, smelling ash and almond oil again.</p>
      <p>You beat the flames with a hearth rug. Half the manuscript survives. The burned pages are not Elias's ending—they are Owen's forged "sedative log" meant to frame Juno.</p>
      <p class="clue-reveal">In the ashes: a partial fax header—Owen ordered digitalis refill two days ago, charged to the retreat's medical fund.</p>
    `,
    choices: () => [
      {
        tag: "Urgent",
        label: "Check the conservatory — Vera went there alone",
        next: "conservatory",
        raiseStakes: 2,
        clue: {
          id: "burned-frame",
          text: "Burned pages were forged sedative logs framing Juno. Fax ash shows Owen ordered digitalis refill two days ago.",
        },
        flag: "knowsBurnedEvidence",
      },
      {
        tag: "Trap",
        label: "Hide in the gallery and watch who returns to the library for the remaining pages",
        next: "gallery_stakeout",
        raiseStakes: 1,
      },
    ],
    journalHint: () => "The killer is still editing the story. Act before the last chapter burns.",
  },

  gallery_stakeout: {
    chapter: "Act IV — Footsteps in Oil",
    chapterMark: "V",
    text: () => `
      <p>You wait among portraits of Blackthorns who look guilty in any light. Owen enters the library alone, searching the desk—not for evidence, but for the real digitalis receipt. He pockets it.</p>
      <p>You have seen enough.</p>
    `,
    choices: () => [
      {
        tag: "Next",
        label: "Race to the conservatory before someone else disappears",
        next: "conservatory",
        clue: {
          id: "owen-receipt",
          text: "You witnessed Owen steal the digitalis receipt from the library after the fire.",
        },
        flag: "sawOwenSteal",
        suspicion: { owen: 2 },
        raiseStakes: 1,
      },
    ],
  },

  conservatory: {
    chapter: "Act IV — The Second Victim?",
    chapterMark: "V",
    text: () => `
      <p>Vera lies crumpled among ferns, breath shallow—sedated, not dead. A note pinned to her collar: <em>STOP DIGGING OR THE NEXT ONE WON'T WAKE.</em></p>
      <p>Owen kneels to "help" before you can stop him. For a heartbeat his bag is open—you see two vial racks, one labeled, one not.</p>
      <p class="twist dialogue">Juno whispers: "That's the same sedative he gave me at six. I couldn't keep my eyes open during the argument."</p>
    `,
    choices: () => [
      {
        tag: "Decide",
        label: "Gather everyone for a final accusation in the library",
        next: "finale_setup",
        clue: {
          id: "vera-drugged",
          text: "Vera drugged with Owen's sedative. Threat note left. Owen had duplicate unlabeled vials in his bag.",
        },
        flag: "knowsVeraAttacked",
        raiseStakes: 2,
      },
    ],
  },

  finale_setup: {
    chapter: "Finale — The Last Chapter",
    chapterMark: "VI",
    text: (s) => {
      const evidence = [
        s.flags.knowsStaging,
        s.flags.knowsOwenMotive,
        s.flags.knowsBurnedEvidence || s.flags.sawOwenSteal,
        s.flags.knowsTimeline,
      ].filter(Boolean).length;
      return `
        <p>The storm breaks at last—or seems to. Gray dawn leaks through the library windows. Survivors stand among shelves like jurors in a novel that has run out of pages.</p>
        <p>You have ${evidence} threads of truth strong enough to weave a verdict. The rest is noise: stolen manuscripts, blackmail knives, planted cufflinks, publicity stunts gone lethal.</p>
        <p class="dialogue">Elias's voice seems to linger in the paper: <em>"The reader must feel clever until the last line—then ashamed they applauded the wrong monster."</em></p>
        <p>Who do you accuse?</p>
      `;
    },
    choices: () => [
      {
        tag: "Accuse",
        label: "Vera Caldwell — the false alibi, the east wing, the stolen pages",
        next: "ending_vera",
      },
      {
        tag: "Accuse",
        label: "Dr. Owen Hale — digitalis, motive, burned frames, left hand",
        next: "ending_evaluate",
      },
      {
        tag: "Accuse",
        label: "Juno Reyes — stolen book, almond diffuser, public feud",
        next: "ending_juno",
      },
      {
        tag: "Accuse",
        label: "Margot Blackthorn — Harrow scandal, cufflink, knife",
        next: "ending_margot",
      },
      {
        tag: "Accuse",
        label: "Silas Penn — mud, passage access, he found the body first",
        next: "ending_silas",
      },
    ],
  },

  ending_evaluate: {
    chapter: "Epilogue",
    chapterMark: "—",
    text: (s) => {
      const tier = endingTier(s);
      if (tier === "perfect") return endingPerfect(s);
      if (tier === "good") return endingGood(s);
      return endingPartial(s);
    },
    choices: () => [],
  },

  ending_vera: {
    chapter: "Epilogue",
    chapterMark: "—",
    text: () => `
      <p class="epilogue-title">The Wrong Cleverness</p>
      <p>You accuse Vera. Owen confesses—to protect her. The truth emerges messily: he administered digitalis in wine through the servants' passage after Silas left, then staged almond scent and cyanide whispers.</p>
      <p>Vera goes free. Owen loses his license. You solved the murder but applauded the wrong monster, exactly as Elias predicted. Juno's novel is published posthumously under her name. You are remembered as almost brilliant.</p>
    `,
    choices: () => [],
    endingClass: "ending-lose",
  },

  ending_juno: {
    chapter: "Epilogue",
    chapterMark: "—",
    text: () => `
      <p class="epilogue-title">The Obvious Red Herring</p>
      <p>Juno is arrested. Three chapters later—metaphorically—Owen's duplicate vials surface in a charity auction. The real killer watches you sign a book deal about "your" investigation of the wrong suspect.</p>
      <p>Writers at the retreat never invite you back. The almond diffuser becomes exhibit A in a podcast that gets the facts wrong.</p>
    `,
    choices: () => [],
    endingClass: "ending-lose",
  },

  ending_margot: {
    chapter: "Epilogue",
    chapterMark: "—",
    text: () => `
      <p class="epilogue-title">Class War, Wrong Crime</p>
      <p>Margot's blackmail knife convicts her in the court of gossip. Months later, Owen overdoses in a hotel. A letter surfaces: he killed Elias for his wife's memory and let Margot take the narrative weight because "fiction needs a better villain than a grieving doctor."</p>
      <p>You freed a killer by choosing the suspect who looked most like a novel's answer.</p>
    `,
    choices: () => [],
    endingClass: "ending-lose",
  },

  ending_silas: {
    chapter: "Epilogue",
    chapterMark: "—",
    text: () => `
      <p class="epilogue-title">The Servant Did It (You Wish)</p>
      <p>Silas is innocent. His testimony would have saved you. Instead, he resigns, the manor closes, and Vera's manuscript pages—Elias's last theft—burn in a boiler accident that feels like plot convenience.</p>
      <p>Owen walks free until a nurse in Zurich recognizes his name from a true-crime forum. Your accusation is a footnote.</p>
    `,
    choices: () => [],
    endingClass: "ending-lose",
  },
};

function endingPerfect(s) {
  return `
    <p class="epilogue-title">The Last Line, Earned</p>
    <p>You lay it out: digitalis, not cyanide—the almond theatre from Juno's diffuser. Owen's left-handed grip on Elias's wrist. The forged logs burned in the library. The fax ash. The stolen receipt you saw—or the refill order in the ashes. His wife's chart. Vera drugged with his own sedative when she got close.</p>
    <p class="dialogue">Owen's shoulders fold. "He signed my name on her death in print. I signed his in life. You tell the story. Make them understand I was a person before I was a plot twist."</p>
    <p class="clue-reveal twist">Final twist: In Elias's surviving pages, the killer was a doctor who loved the victim's widow in fiction—but in the margin, in Elias's hand: <em>O.H. — too on the nose? revise.</em> He knew. He invited you all anyway. The retreat was research.</p>
    <p>You are not proud. You are correct. Juno dedicates her novel to you: <em>For Alex, who read the room.</em> Writers whisper that Blackthorn Manor still has one locked door that opens when it rains. Adventure, you suppose, never really ends.</p>
  `;
}

function endingGood(s) {
  return `
    <p class="epilogue-title">Justice, Slightly Bent</p>
    <p>Owen breaks when you corner him on digitalis and motive. He does not confess to framing Juno, but the jury does not need that thread. Vera survives. Margot keeps the manor. Silas plants white roses where the library mud once stained the carpet.</p>
    <p>You missed a flourish—perhaps the receipt, perhaps the siblings' secret—but the killer does not walk free. In mystery, that counts as a win. In literature, you needed one more revision pass.</p>
  `;
}

function endingPartial(s) {
  return `
    <p class="epilogue-title">Right Name, Thin Proof</p>
    <p>You accuse Owen on instinct. He laughs once—then Juno produces the sedative vial from his bag. He crumbles. Your theory was right; your evidence was a house of cards the wind was already knocking down.</p>
    <p>The case closes. You feel the peculiar shame of the genre: correct, but not clever. Elias would have hated your ending. Readers might still buy it.</p>
  `;
}

["ending_vera", "ending_juno", "ending_margot", "ending_silas"].forEach((id) => {
  SCENES[id].choices = () => [];
});

function resetGame() {
  localStorage.removeItem(STORAGE_KEY);
  const state = initialState();
  document.getElementById("restart-btn").hidden = true;
  document.getElementById("story-panel").className = "story-panel";
  renderScene(state);
  return state;
}

function init() {
  renderSuspects();

  const intro = document.getElementById("intro-modal");
  intro.showModal();

  let state = getState();

  document.getElementById("start-game").addEventListener("click", () => {
    intro.close();
    if (state.scene === "prologue" && state.clues.length === 0) {
      renderScene(state);
    } else {
      renderScene(state);
    }
  });

  document.getElementById("journal-toggle").addEventListener("click", () => {
    const stage = document.querySelector(".stage");
    const open = stage.classList.toggle("journal-open");
    document.getElementById("journal-panel").ariaHidden = !open;
    document.getElementById("journal-toggle").setAttribute("aria-expanded", open);
  });

  document.getElementById("close-journal").addEventListener("click", () => {
    document.querySelector(".stage").classList.remove("journal-open");
    document.getElementById("journal-panel").ariaHidden = true;
    document.getElementById("journal-toggle").setAttribute("aria-expanded", "false");
  });

  document.getElementById("restart-btn").addEventListener("click", () => {
    state = resetGame();
  });

  if (state.clues.length > 0 && state.scene !== "prologue") {
    intro.close();
    renderScene(state);
  }
}

document.addEventListener("DOMContentLoaded", init);
