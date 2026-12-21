// Dolmenwood camping procedure (DPB p158-159). The GM's Camping Procedure macro opens the set-up window: who does which
// job, who watches when, and each character's bedding. It posts a chat card that the night is played out on: players
// click the buttons for their own characters (firewood, cooking, entertaining, Constitution Checks to sleep), the GM
// clicks the rest. Watchers roll to stay awake, one watch at a time. The encounter check is whispered to the GM.
// The camp's state is a flag on the card. Players can't change the GM's card, so a player's click posts a normal roll
// message flagged for the camp, and the active GM's client reads the result from it.
const MODULE = "silentcatfarts-shared-assets";
const MIN_SLEEP = 6, CHECK_TARGET = 4;

// ---------- Rules (no Foundry calls, so they can be tested on their own) ----------

// Sleep Difficulty table (DPB p159), by season, fire and bedding: 0 none, 1 bedroll or tent, 2 bedroll and tent
const SLEEP = {
    winter: { noFire: ["impossible", "impossible", "difficult"], fire: ["impossible", "difficult", "moderate"] },
    spring: { noFire: ["difficult", "moderate", "moderate"], fire: ["difficult", "easy", "easy"] },
    summer: { noFire: ["moderate", "easy", "easy"], fire: ["moderate", "easy", "easy"] },
    autumn: { noFire: ["difficult", "moderate", "moderate"], fire: ["difficult", "easy", "easy"] }
};
export const sleepDifficulty = (season, fire, bedding) => SLEEP[season][fire ? "fire" : "noFire"][bedding];

// Ability Check: 1d6 + modifiers against 4. A natural 1 always fails and a natural 6 always succeeds.
export const checkPasses = (natural, total) => natural === 6 || (natural !== 1 && total >= CHECK_TARGET);

// Falling asleep on watch (optional rule): the size of the die, asleep on a 1
export const watchDie = con => con >= 15 ? 20 : con <= 6 ? 6 : 10;

// The night's length and watches for this many watches: everyone sleeps at least 6 hours and, if there is time for it,
// somebody is always on guard. Two or three need a longer night than the usual 8 hours: a day's travel leaves 12 hours
// (DPB p156), but a forced march only 8, so then (as with a single watcher) they stand 2 hours each and the rest of the
// night is unguarded. count is how many watches the night divides into, guarded or not.
export function nightPlan(watches, short = false) {
    if (watches < 2 || (short && watches < 4)) return { night: 8, hours: 2, count: 4 };
    const night = { 2: 12, 3: 9 }[watches] ?? 8;
    return { night, hours: night / watches, count: watches };
}

// Number the watches in use 1, 2, 3… without gaps. Characters sharing a number share the watch.
export function numberWatches(chosen) {
    const used = [...new Set(chosen.filter(w => w > 0))].sort((a, b) => a - b);
    return { watches: chosen.map(w => w > 0 ? used.indexOf(w) + 1 : 0), used: used.length };
}

export function hoursText(hours) {
    const minutes = Math.round(hours * 60), h = Math.floor(minutes / 60), m = minutes % 60;
    return [h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ");
}

// Move the night on as far as the rolls made so far allow (changes camp). A watch is held while anyone on it is awake.
// Once a whole watch nods off nobody wakes the next one, so later watchers sleep on. Returns true when the encounter
// happens: in its own watch, or with the whole camp asleep if an earlier watch nodded off.
export function advanceNight(camp) {
    while (camp.phase === "watch") {
        const here = camp.party.filter(p => p.watch === camp.current);
        if (here.some(p => p.awake === undefined)) return false;
        const awake = here.filter(p => p.awake).map(p => p.id);
        if (here.length && !awake.length) camp.brokenAt = camp.current;
        if (camp.current === camp.encounterWatch || (camp.brokenAt && camp.encounterWatch)) {
            camp.awakeAtEncounter = awake;
            camp.phase = "encounter";
            return true;
        }
        if (camp.brokenAt || camp.current >= camp.count) camp.phase = "sleep";
        else camp.current++;
    }
    return false;
}

// Who lost sleep to a watch: those who rolled for one and, as an encounter wakes the camp, those still due one after it
export const stoodWatch = (camp, p) => !!p.watch && (p.awake !== undefined || (!!camp.encounterWatch && p.watch > camp.current));

// What a watch costs: hours of sleep left, and whether it broke the sleep up (the first and last watches don't)
export const watchCost = (watch, { night, hours, count }, stood) => ({
    sleep: night - (stood ? hours : 0),
    interrupted: stood && watch > 1 && watch < count
});

export const sleepModifier = ({ difficulty, meal, company }) => (difficulty === "difficult" ? -2 : 0) + (meal ? 1 : 0) + company;

// When the party settles down to sleep: each character's difficulty, and the nights that need no roll
export function settleSleep(camp) {
    const meal = camp.party.some(p => p.cooked === "good");
    const company = camp.party.some(p => p.played === "discord") ? -1 : camp.party.some(p => p.played === "good") ? 1 : 0;
    for (const p of camp.party) {
        const cost = watchCost(p.watch, camp, stoodWatch(camp, p));
        p.interrupted = cost.interrupted;
        p.short = cost.sleep < MIN_SLEEP;
        p.difficulty = sleepDifficulty(camp.season, camp.warm, p.bedding);
        p.sleepMod = sleepModifier({ difficulty: p.difficulty, meal, company });
        if (p.short || p.difficulty === "impossible") p.slept = false;
        else if (p.difficulty === "easy") p.slept = true;
    }
}

// Take this many bundles from the party's: stacks is [{ qty, hours, … }]. Returns the stacks used, with how many (take).
export function pickBundles(stacks, wanted) {
    const used = [];
    for (const stack of stacks) {
        const take = Math.min(wanted, stack.qty);
        if (take > 0) used.push({ ...stack, take });
        wanted -= take;
    }
    return used;
}

// ---------- Foundry ----------

const esc = s => foundry.utils.escapeHTML(String(s));
const signed = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "";
const term = n => n ? ` ${n < 0 ? "-" : "+"} ${Math.abs(n)}` : "";
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);
const campOf = message => message?.getFlag(MODULE, "camp");
const DIFFICULTY = { easy: "Easy", moderate: "Moderate", difficult: "Difficult", impossible: "Impossible" };
const BEDDING = ["No bedding", "Bedroll or tent", "Bedroll and tent"];
const SETUP = { site: "Prepare site", wood: "Firewood", water: "Water", none: "None" };
const EVENING = { cook: "Cook", entertain: "Entertain", none: "None" };

// The active Party actor (system 2.7.0+): the only one, else the one chosen in the party viewer
function activeParty() {
    const parties = game.actors.filter(a => a.type === "Party");
    if (parties.length < 2) return parties[0];
    return parties.find(p => p.id === game.settings.get("dolmenwood", "activeParty")) ?? parties[0];
}

// The active party's adventurers, else the selected tokens', else the players' characters. Before system 2.7.0 the
// party viewer kept its members in a setting; 2.7.0 moves them to a Party actor and stops updating that setting.
function partyActors() {
    const party = activeParty();
    const viewer = party
        ? (party._source.system.members ?? []).map(id => game.actors.get(id))
        : (game.settings.settings.has("dolmenwood.partyMembers") ? game.settings.get("dolmenwood", "partyMembers") ?? [] : [])
            .map(e => game.scenes.get(e.sceneId)?.tokens.get(e.tokenId)?.actor);
    const sources = [viewer, (canvas.tokens?.controlled ?? []).map(t => t.actor), game.users.filter(u => !u.isGM).map(u => u.character)];
    for (const list of sources) {
        const actors = [...new Map(list.filter(a => a?.type === "Adventurer").map(a => [a.uuid, a])).values()];
        if (actors.length) return actors;
    }
    return [];
}

function beddingOf(actor) {
    const has = re => actor.items.some(i => re.test(i.name) && (i.system.quantity ?? 1) > 0);
    return (has(/\bbedroll\b/i) ? 1 : 0) + (has(/\btent\b/i) ? 1 : 0);
}

// Firewood in the party's inventories, e.g. the Premium Game's "Firewood (Bundle, 8 Hours)"
const firewoodOf = actors => actors.flatMap(a => a.items.filter(i => /^firewood\b/i.test(i.name) && (i.system.quantity ?? 1) > 0)
    .map(i => ({ actor: a.uuid, owner: a.name, item: i.id, qty: i.system.quantity ?? 1, hours: Number(i.name.match(/(\d+)\s*hours?/i)?.[1] ?? 8) })));

// The fire is burning for the night: take the bundles out of the inventories
async function burnBundles(bundles) {
    for (const b of bundles) {
        const item = (await fromUuid(b.actor))?.items.get(b.item);
        if (!item) { ui.notifications.warn(`${b.owner} no longer has the firewood used for this camp.`); continue; }
        const left = (item.system.quantity ?? 1) - b.take;
        if (left > 0) await item.update({ "system.quantity": left });
        else await item.delete();
    }
}

export async function openCamp() {
    if (!game.user.isGM) return ui.notifications.warn("Only the GM can set up camp.");
    const actors = partyActors();
    if (!actors.length) return ui.notifications.warn("Add the characters to the Party actor (or select their tokens) first.");
    const dw = game.dolmenwood;
    const season = dw.getSeason(dw.worldTimeToCalendar(game.time.worldTime).monthKey);
    const weather = dw.getWeather() ?? {};
    const wet = (weather.effects ?? "").includes("W");
    const last = game.settings.get(MODULE, "campLast") ?? {};
    const hexChance = await dw.getWildernessEncounterChance({ time: "night" });
    const chance = Number.isInteger(hexChance) ? hexChance : last.chance ?? 1;
    const stacks = firewoodOf(actors);
    const bundles = stacks.reduce((sum, b) => sum + b.qty, 0);
    const option = (value, label, selected) => `<option value="${value}"${selected ? " selected" : ""}>${label}</option>`;
    const radios = (i, group, choices, value) => Object.entries(choices).map(([key, label]) =>
        `<label style="display:flex;align-items:center;gap:4px;white-space:nowrap"><input type="radio" name="${group}${i}" value="${key}"${key === value ? " checked" : ""}> ${label}</label>`).join("");
    // last time's watches, or everyone in order if the party has changed
    const same = Object.keys(last.party ?? {}).length === actors.length && actors.every(a => last.party[a.uuid]);
    const rows = actors.map((a, i) => {
        const was = last.party?.[a.uuid] ?? {};
        return `<tr style="background:none;border-top:1px solid rgba(128,128,128,0.4)">
            <td><strong>${esc(a.name)}</strong></td>
            <td><div style="display:grid;grid-template-columns:auto auto;gap:2px 12px;justify-content:start">${radios(i, "setup", SETUP, was.setup ?? (i === 0 ? "site" : "none"))}</div></td>
            <td>${radios(i, "evening", EVENING, was.evening ?? "none")}</td>
            <td><select name="bedding${i}" style="width:auto;min-width:170px">${BEDDING.map((b, n) => option(n, b, n === beddingOf(a))).join("")}</select></td>
            <td><select name="watch${i}" style="width:auto;min-width:90px">${[0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => option(n, n || "None", n === (same ? was.watch ?? 0 : i < 8 ? i + 1 : 0))).join("")}</select></td>
        </tr>`;
    }).join("");
    const content = `
        <p>${weather.text ? `Weather: <strong>${esc(weather.text)}</strong>${wet ? " (wet)" : ""}` : "No weather rolled today."}</p>
        <div class="form-group"><label>Season</label><select name="season">${Object.keys(SLEEP).map(s => option(s, s[0].toUpperCase() + s.slice(1), s === season)).join("")}</select></div>
        <div class="form-group"><label>Firewood conditions</label><select name="wood">${option(0, "Normal", !wet)}${option(-1, "Damp (−1)", wet)}${option(-2, "Snow (−2)")}${option(-4, "Heavy rain (−4)")}</select></div>
        ${bundles ? `<div class="form-group"><label>Firewood bundles to burn</label><select name="bundles">${Array.from({ length: bundles + 1 }, (_, n) =>
            option(n, n ? `${n} (${pickBundles(stacks, n).reduce((sum, b) => sum + b.take * b.hours, 0)} hours)` : `None (${bundles} carried)`)).join("")}</select></div>` : ""}
        <div class="form-group"><label>Other firewood (hours)</label><input type="number" name="carried" value="0" min="0" max="48"></div>
        <label class="checkbox"><input type="checkbox" name="hardFire"${wet ? " checked" : ""}> Lighting the fire is difficult (4-in-6)</label>
        <div class="form-group"><label>Night encounter chance</label><select name="chance">${[1, 2, 3, 4, 5, 6].map(n => option(n, `${n}-in-6`, n === chance)).join("")}</select></div>
        <label class="checkbox"><input type="checkbox" name="short"> Only 8 hours to rest (e.g. after a forced march)</label>
        <table><thead><tr><th>Character</th><th>Setting up</th><th>Evening</th><th>Bedding</th><th>Watch</th></tr></thead><tbody>${rows}</tbody></table>
        <p data-camp-plan></p>
        <p class="hint">Bedding is read from each inventory. A tent sleeps two, so change it for anyone sharing.</p>`;
    const camp = await foundry.applications.api.DialogV2.wait({
        window: { title: "Set Up Camp", icon: "fa-solid fa-campground" },
        position: { width: Math.min(960, window.innerWidth - 40) },
        content,
        rejectClose: false,
        // say what the chosen watches mean for the night, as they are chosen
        render: (event, dialog) => {
            const form = dialog.element.querySelector("form") ?? dialog.element;
            const show = () => {
                const { used } = numberWatches(actors.map((a, i) => Number(form.querySelector(`[name="watch${i}"]`).value)));
                const { night, hours, count } = nightPlan(used, form.querySelector("[name='short']").checked);
                const bare = (count - used) * hours;
                form.querySelector("[data-camp-plan]").textContent = used
                    ? `${night}-hour night, ${used} ${used === 1 ? "watch" : "watches"} of ${hoursText(hours)}. Each watcher sleeps ${hoursText(night - hours)}${bare ? `. The last ${hoursText(bare)} are unguarded` : ""}.`
                    : `${night}-hour night with nobody on watch.`;
            };
            form.addEventListener("change", show);
            show();
        },
        buttons: [{
            action: "camp", label: "Set Up Camp", icon: "fa-solid fa-campground", default: true,
            callback: (event, button) => {
                const el = button.form.elements;
                const { watches, used } = numberWatches(actors.map((a, i) => Number(el[`watch${i}`].value)));
                const burning = pickBundles(stacks, Number(el.bundles?.value ?? 0));
                return {
                    phase: "evening", ...nightPlan(used, el.short.checked), season: el.season.value, wood: Number(el.wood.value), hardFire: el.hardFire.checked,
                    chance: Number(el.chance.value), burning,
                    fuel: Math.max(0, Number(el.carried.value) || 0) + burning.reduce((sum, b) => sum + b.take * b.hours, 0),
                    fire: false, fireTried: false, meal: null, company: null,
                    party: actors.map((a, i) => ({
                        id: a.uuid, name: a.name, setup: el[`setup${i}`].value, evening: el[`evening${i}`].value,
                        bedding: Number(el[`bedding${i}`].value), watch: watches[i]
                    }))
                };
            }
        }, { action: "cancel", label: "Cancel", icon: "fa-solid fa-times" }]
    });
    if (!camp || typeof camp !== "object") return;
    if (!camp.party.some(p => p.setup === "site")) ui.notifications.warn("Nobody is preparing the campsite: at least one character must stay to do it (DPB p158).");
    await game.settings.set(MODULE, "campLast", { chance: camp.chance,
        party: Object.fromEntries(camp.party.map(({ id, setup, evening, watch }) => [id, { setup, evening, watch }])) });
    settleFire(camp);
    return ChatMessage.create({ content: render(camp), speaker: { alias: "Camping" }, flags: { [MODULE]: { camp } } });
}

// Fire building succeeds by itself in normal conditions, once everyone fetching wood is back
function settleFire(camp) {
    const waiting = camp.party.some(p => p.setup === "wood" && p.found === undefined);
    if (!waiting && camp.fuel > 0 && !camp.hardFire) camp.fire = true;
}

// ---------- The card ----------

// the system's cards set labels in bold capitals, which is hard going for whole sentences
const LABEL = "display:block;width:100%;text-align:left;white-space:normal;text-transform:none;font-weight:normal;letter-spacing:normal";
const line = (text, cls = "") => `<div class="roll-section ${cls}" style="padding:5px 8px;margin:3px 0"><span class="roll-label ${cls}" style="${LABEL}">${text}</span></div>`;
// kind: what to roll. p: whose roll it is (that character's owners and the GM see the button, others see what is being
// waited for); none: GM only
const button = (kind, label, icon, p, waiting) =>
    `<button type="button" data-camp-action="${kind}"${p ? ` data-camp-actor="${p.id}" data-camp-waiting="${esc(p.name)} ${waiting}…"` : " data-camp-gm"}
        style="display:flex;align-items:center;justify-content:flex-start;gap:8px;width:100%;height:auto;min-height:32px;margin:3px 0;padding:4px 10px;text-align:left;white-space:normal">
        <i class="fa-solid ${icon}" style="width:20px;text-align:center"></i><span>${label}</span></button>`;

function render(camp) {
    const out = [];
    const names = list => list.map(p => esc(p.name)).join(", ");
    const doing = (key, job) => camp.party.filter(p => p[key] === job);
    const evening = camp.phase === "evening";
    if (doing("setup", "site").length) out.push(line(`<strong>Campsite:</strong> ${names(doing("setup", "site"))}`));
    if (doing("setup", "water").length) out.push(line(`<strong>Water:</strong> ${names(doing("setup", "water"))} (waterskins refilled)`));
    for (const b of camp.burning ?? []) out.push(line(`<strong>Carried firewood:</strong> ${b.take} ${b.take === 1 ? "bundle" : "bundles"} from ${esc(b.owner)} (${b.take * b.hours} hours)`));
    for (const p of doing("setup", "wood")) {
        if (p.found !== undefined) out.push(line(`<strong>Firewood:</strong> ${esc(p.name)} finds ${p.found ? `enough for ${p.found} hour${p.found === 1 ? "" : "s"}` : "nothing that will burn"}`));
        else if (evening) out.push(button("wood", `${esc(p.name)}: fetch firewood`, "fa-tree", p, "is fetching firewood"));
    }
    const waiting = evening && doing("setup", "wood").some(p => p.found === undefined);
    if (camp.fire) out.push(line(`<strong>Campfire:</strong> lit, wood for ${camp.fuel} hour${camp.fuel === 1 ? "" : "s"}`, "success"));
    else if (!waiting) {
        out.push(line(`<strong>Campfire:</strong> ${camp.fuel ? (camp.fireTried ? "it won't light" : "not lit yet") : "no wood, no fire"}`, camp.fireTried || !camp.fuel ? "failure" : ""));
        if (evening && camp.fuel) out.push(button("fire", "Light the fire (4-in-6)", "fa-fire"));
    }
    for (const p of doing("evening", "cook")) {
        if (p.cooked) out.push(line(`<strong>Meal:</strong> ${esc(p.name)} ${{ good: "cooks an especially tasty dish (+1 to sleep)", plain: "cooks something palatable",
            save: "must Save Versus Doom or ruin the meal", ruined: "ruins the meal: the ingredients are wasted" }[p.cooked]}`, p.cooked === "good" ? "success" : p.cooked === "ruined" ? "failure" : ""));
        if (!p.cooked && !camp.fire) out.push(line(`<strong>Meal:</strong> ${esc(p.name)} ${evening ? "will cook once the fire is lit" : "had no fire to cook on"}`));
        if (evening && !p.cooked && camp.fire) out.push(button("cook", `${esc(p.name)}: cook (Wisdom)`, "fa-utensils", p, "is cooking"));
        if (evening && p.cooked === "save") out.push(button("cookSave", `${esc(p.name)}: Save Versus Doom`, "fa-skull", p, "must Save Versus Doom"));
    }
    for (const p of doing("evening", "entertain")) {
        if (p.played) out.push(line(`<strong>Camaraderie:</strong> ${esc(p.name)} ${{ good: "lifts everyone's spirits (+1 to sleep)", flat: "falls flat",
            save: "must Save Versus Doom or sow discord", discord: "brings ridicule and discord (−1 to sleep)" }[p.played]}`, p.played === "good" ? "success" : p.played === "discord" ? "failure" : ""));
        if (evening && !p.played) out.push(button("entertain", `${esc(p.name)}: entertain (Charisma)`, "fa-music", p, "is about to entertain"));
        if (evening && p.played === "save") out.push(button("entertainSave", `${esc(p.name)}: Save Versus Doom`, "fa-skull", p, "must Save Versus Doom"));
    }
    const watches = camp.party.filter(p => p.watch).sort((a, b) => a.watch - b.watch);
    out.push(line(`<strong>Night (${hoursText(camp.night)}), watches (${hoursText(camp.hours)} each):</strong> ${watches.length ? watches.map(p => `${p.watch}. ${esc(p.name)}`).join(", ") : "none"}`));
    if (evening) out.push(button("night", "Night falls", "fa-moon"));
    for (const p of watches) {
        if (p.awake !== undefined) out.push(line(`<strong>Watch ${p.watch}:</strong> ${esc(p.name)} ${p.awake ? "stays awake" : "<strong>nods off!</strong>"}`, p.awake ? "success" : "failure"));
        else if (camp.phase === "watch" && p.watch === camp.current) out.push(button("watch", `${esc(p.name)}: stay awake on watch ${p.watch} (d${p.die})`, "fa-eye", p, `is on watch ${p.watch}`));
    }
    if (camp.brokenAt && camp.brokenAt < camp.count) out.push(line("Nobody wakes the next watch, and the whole camp sleeps on."));
    if (camp.phase === "encounter") {
        out.push(line("<strong>Something stirs in the night…</strong>", "failure"));
        out.push(button("settle", "Encounter over: back to sleep", "fa-bed"));
    }
    if (["sleep", "done"].includes(camp.phase)) {
        for (const p of camp.party) {
            const why = p.short ? `under ${MIN_SLEEP} hours` : DIFFICULTY[p.difficulty];
            if (p.slept === undefined) out.push(button("sleep", `${esc(p.name)}: sleep, ${why} (Constitution${signed(p.sleepMod) ? ` ${signed(p.sleepMod)}` : ""})`, "fa-bed", p, "is trying to sleep"));
            else out.push(line(`<strong>${esc(p.name)}:</strong> ${p.slept ? "a good night's rest" : "slept badly"} (${why})`, p.slept ? "success" : "failure"));
        }
        if (camp.phase === "sleep" && camp.party.every(p => p.slept !== undefined)) out.push(button("morning", "Morning: heal and tire", "fa-sun"));
        if (camp.phase === "done") out.push(...(camp.morning ?? []).map(text => line(text)));
    }
    const title = { evening: "Making Camp", watch: "Night Watch", encounter: "Night Watch", sleep: "Night in Camp", done: "Morning" }[camp.phase];
    return `<div class="dolmen encounter-roll camping-card"><div class="roll-header"><i class="fa-solid fa-campground"></i>
        <div class="roll-info"><h3>${title}</h3><span class="roll-type">${camp.season[0].toUpperCase()}${camp.season.slice(1)}</span></div></div>
        <div class="roll-body">${out.join("")}</div></div>`;
}

// Changes are made one after another on the active GM's client, so two players rolling at once don't overwrite each other
let queue = Promise.resolve();
function change(messageId, fn) {
    queue = queue.then(async () => {
        const message = game.messages.get(messageId);
        const camp = foundry.utils.deepClone(campOf(message));
        if (!camp || (await fn(camp)) === false) return;
        await message.update({ content: render(camp), [`flags.${MODULE}.camp`]: camp });
    }).catch(err => {
        console.error(`${MODULE} | camping`, err);
        ui.notifications.error(`Camping failed: ${err.message}`);
    });
    return queue;
}

// ---------- Players' rolls ----------

const ABILITY = { cook: "wisdom", entertain: "charisma", sleep: "constitution" };
const TITLE = { wood: "Fetching Firewood", cook: "Cooking", cookSave: "Cooking", entertain: "Camaraderie", entertainSave: "Camaraderie", watch: "Staying Awake on Watch", sleep: "Sleep" };

// Whether the card still wants this roll
const wants = (camp, p, kind) => !!p && {
    wood: camp.phase === "evening" && p.setup === "wood" && p.found === undefined,
    cook: camp.phase === "evening" && p.evening === "cook" && camp.fire && !p.cooked,
    cookSave: camp.phase === "evening" && p.cooked === "save",
    entertain: camp.phase === "evening" && p.evening === "entertain" && !p.played,
    entertainSave: camp.phase === "evening" && p.played === "save",
    watch: camp.phase === "watch" && p.watch === camp.current && p.awake === undefined,
    sleep: camp.phase === "sleep" && p.slept === undefined
}[kind];

const rolling = new Set();
async function playerRoll(message, kind, actorUuid) {
    const camp = campOf(message);
    const p = camp.party.find(q => q.id === actorUuid);
    const key = `${message.id}.${actorUuid}.${kind}`;
    if (rolling.has(key)) return;
    if (!wants(camp, p, kind)) return ui.notifications.warn("That roll is already made, or can't be made yet. If that looks wrong, press F5 and try again.");
    if (!game.users.activeGM) return ui.notifications.warn("A GM needs to be online to run the camp.");
    const actor = await fromUuid(actorUuid);
    if (!actor?.isOwner) return ui.notifications.warn(`You can only roll for your own character, not ${p.name}.`);
    rolling.add(key);
    setTimeout(() => rolling.delete(key), 5000);
    const final = actor.system.final;
    let formula, flavor = TITLE[kind];
    if (kind === "wood") formula = `1d6${term(camp.wood)}`;
    else if (kind === "watch") {
        formula = `1d${p.die}`;
        flavor += " (asleep on a 1)";
    } else if (kind.endsWith("Save")) {
        formula = "1d20";
        flavor += `: Save Versus Doom (${final.saves.doom})`;
    } else {
        formula = `1d6${term(final.abilities[ABILITY[kind]].mod)}${term(kind === "sleep" ? p.sleepMod : 0)}`;
        flavor += `: ${ABILITY[kind][0].toUpperCase()}${ABILITY[kind].slice(1)} Check (${CHECK_TARGET}+)`;
    }
    const roll = await new Roll(formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor, flags: { [MODULE]: { campRoll: { camp: message.id, kind, actor: actorUuid } } } });
}

// The encounter begins: tell the GM who is awake, and have the Premium Game roll what it is
async function nightEncounter(camp) {
    const awake = camp.party.filter(p => camp.awakeAtEncounter.includes(p.id)).map(p => esc(p.name));
    await whisper("Night Encounter", [`It happens in <strong>watch ${camp.encounterWatch}</strong>.`, awake.length
        ? `Awake: <strong>${awake.join(", ")}</strong>. Everyone asleep is automatically surprised; the party's Surprise Roll is for those awake.`
        : "<strong>The whole camp is asleep</strong> and automatically surprised."]);
    // the check is already made, so ask for a certain encounter
    if (game.dolmenwood.hasWildernessEncounter()) await game.dolmenwood.rollWildernessEncounter({ time: "night", travel: "wild", fire: camp.warm, chance: 6 });
}

// On the active GM's client: read a camp roll's result into the card
async function takeRoll(message) {
    const data = message.getFlag(MODULE, "campRoll");
    if (!data || !game.users.activeGM?.isSelf) return;
    const actor = await fromUuid(data.actor);
    if (!actor?.testUserPermission(message.author, "OWNER")) return;
    const roll = message.rolls[0];
    const natural = roll?.dice[0]?.total;
    if (!natural) return;
    await game.dice3d?.waitFor3DAnimationByMessageID?.(message.id);
    let encounter = null;
    await change(data.camp, camp => {
        const p = camp.party.find(q => q.id === data.actor);
        if (!wants(camp, p, data.kind)) return false;
        const passes = checkPasses(natural, roll.total);
        const saved = natural === 20 || (natural !== 1 && roll.total >= actor.system.final.saves.doom);
        if (data.kind === "wood") {
            p.found = Math.max(0, roll.total);
            camp.fuel += p.found;
            settleFire(camp);
        }
        if (data.kind === "cook") p.cooked = natural === 1 ? "save" : passes ? "good" : "plain";
        if (data.kind === "cookSave") p.cooked = saved ? "plain" : "ruined";
        if (data.kind === "entertain") p.played = natural === 1 ? "save" : passes ? "good" : "flat";
        if (data.kind === "entertainSave") p.played = saved ? "flat" : "discord";
        if (data.kind === "sleep") p.slept = passes;
        if (data.kind === "watch") {
            p.awake = natural !== 1;
            if (advanceNight(camp)) encounter = camp;
            else if (camp.phase === "sleep") settleSleep(camp);
        }
    });
    if (encounter) await nightEncounter(encounter);
}

// ---------- The GM's buttons ----------

// No rolls are attached: players would see "privately rolled some dice" with their number, which gives an encounter away
const whisper = (title, lines) => ChatMessage.create({
    content: `<div class="dolmen encounter-roll camping-card"><div class="roll-header"><i class="fa-solid fa-moon"></i><div class="roll-info"><h3>${title}</h3></div></div>
        <div class="roll-body">${lines.map(l => line(l)).join("")}</div></div>`,
    speaker: { alias: "Camping" }, whisper: gmIds()
});

async function lightFire(message) {
    const roll = await new Roll("1d6").evaluate();
    await roll.toMessage({ speaker: { alias: "Camping" }, flavor: "Lighting the fire (4-in-6)" });
    await change(message.id, camp => {
        if (camp.phase !== "evening" || camp.fire) return false;
        camp.fireTried = true;
        camp.fire = roll.total <= 4;
    });
}

async function nightFalls(message) {
    const before = campOf(message);
    const undone = before.party.filter(p => ["wood", "cook", "cookSave", "entertain", "entertainSave"].some(k => wants(before, p, k)));
    const answer = await foundry.applications.api.DialogV2.wait({
        window: { title: "Night Falls", icon: "fa-solid fa-moon" },
        content: `${undone.length ? `<p>Still to roll: <strong>${undone.map(p => esc(p.name)).join(", ")}</strong>. Those jobs are skipped if you go on.</p>` : ""}
            ${before.fire ? `<label class="checkbox"><input type="checkbox" name="fire" checked> The campfire keeps them warm (wood for ${before.fuel} of ${before.night} hours)</label>` : "<p>There is no campfire.</p>"}`,
        rejectClose: false,
        buttons: [{ action: "night", label: "Night Falls", icon: "fa-solid fa-moon", default: true, callback: (e, b) => ({ warm: !!b.form.elements.fire?.checked }) },
            { action: "cancel", label: "Not Yet", icon: "fa-solid fa-times" }]
    });
    if (!answer || typeof answer !== "object") return;
    let encounter = null;
    await change(message.id, async camp => {
        if (camp.phase !== "evening") return false;
        const rolls = [await new Roll("1d6").evaluate()];
        if (rolls[0].total <= camp.chance) {
            rolls.push(await new Roll(`1d${camp.count}`).evaluate());
            camp.encounterWatch = rolls[1].total;
        }
        if (camp.fire) await burnBundles(camp.burning ?? []);
        camp.phase = "watch";
        camp.current = 1;
        camp.warm = camp.fire && answer.warm;
        for (const p of camp.party) if (p.watch) p.die = watchDie((await fromUuid(p.id))?.system.final?.abilities?.constitution?.score ?? 10);
        await whisper("Night Encounter Check", [`Rolled ${rolls[0].total} (${camp.chance}-in-6): ${camp.encounterWatch
            ? `<strong>an encounter in watch ${camp.encounterWatch}</strong>. It starts when the watches get there.` : "a quiet night."}`]);
        if (advanceNight(camp)) encounter = camp;
        else if (camp.phase === "sleep") settleSleep(camp);
    });
    if (encounter) await nightEncounter(encounter);
}

const backToSleep = message => change(message.id, camp => {
    if (camp.phase !== "encounter") return false;
    camp.phase = "sleep";
    settleSleep(camp);
});

// What a bad night still resets: daily uses come back with the new day (the system's own rest always heals too)
function newDay(actor) {
    const system = actor.system, update = {};
    for (const key of Object.keys(system.traitUsage ?? {})) update[`system.traitUsage.-=${key}`] = null;
    for (const key of Object.keys(system.knackUsage ?? {})) update[`system.knackUsage.-=${key}`] = null;
    for (const [id, data] of Object.entries(system.fairyMagic?.enabled ? system.runeUsage ?? {} : {})) {
        const rune = actor.items.get(id);
        const magnitude = rune?.system.magnitude || "lesser";
        if (rune?.type === "Rune" && data.used > 0 && (magnitude === "lesser" || (magnitude === "greater" && system.level >= 10))) update[`system.runeUsage.-=${id}`] = null;
    }
    return update;
}

async function morning(message) {
    const before = campOf(message);
    const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Morning" },
        content: `<p>Apply the night's rest?</p><ul>${before.party.map(p => `<li>${esc(p.name)}: ${p.slept ? "heals 1 HP" : "no healing, exhaustion −1"}</li>`).join("")}</ul>`
    });
    if (!ok) return;
    await change(message.id, async camp => {
        if (camp.phase !== "sleep") return false;
        camp.phase = "done";
        camp.morning = [];
        for (const p of camp.party) {
            const actor = await fromUuid(p.id);
            if (!actor) continue;
            // only the exhaustion that bad nights gave is cured by a good one; other causes need their own rest
            const tired = actor.getFlag(MODULE, "sleepExhaustion") ?? 0;
            const now = actor.system.exhaustion ?? 0;
            if (p.slept) {
                await actor.rest("overnight");
                if (tired) await actor.update({ "system.exhaustion": Math.min(0, now + tired), [`flags.${MODULE}.sleepExhaustion`]: 0 });
            } else {
                const next = Math.max(-4, now - 1);
                await actor.update({ ...newDay(actor), "system.exhaustion": next, [`flags.${MODULE}.sleepExhaustion`]: tired + (now - next) });
                camp.morning.push(`<strong>${esc(p.name)}:</strong> exhausted (${signed(next)} to Attack and Damage)`);
            }
            if (p.slept && !p.interrupted) continue;
            for (const path of ["arcaneMagic", "holyMagic"]) {
                const magic = actor.system[path];
                const slots = magic?.enabled ? Object.values(magic.spellSlots ?? {}).reduce((sum, s) => sum + (s.max || 0), 0) : 0;
                if (!slots) continue;
                const roll = await new Roll(`${slots}d6`).evaluate();
                await game.dice3d?.showForRoll?.(roll, game.user, true);
                const results = roll.dice[0].results.map(r => r.result);
                const lost = results.flatMap((r, i) => r === 1 ? [i + 1] : []);
                camp.morning.push(`<strong>${esc(p.name)}:</strong> ${p.slept ? "woken for a watch" : "slept badly"}, spells fail on a 1 (${results.join(", ")}). ${lost.length ? `Lost, in the order prepared: spell ${lost.join(", ")}` : "All can be prepared"}`);
            }
        }
        camp.morning.push("Update rations and spell durations, and advance the calendar.");
    });
}

const GM_ACTIONS = { fire: lightFire, night: nightFalls, settle: backToSleep, morning };

if (globalThis.Hooks) {
    Hooks.once("init", () => {
        if (game.system.id !== "dolmenwood") return;
        game.settings.register(MODULE, "campLast", { scope: "world", config: false, type: Object, default: {} });
        const module = game.modules.get(MODULE);
        module.api = { ...module.api, openCamp };
        Hooks.on("createChatMessage", takeRoll);
        // each user only sees the buttons they can use
        Hooks.on("renderChatMessageHTML", (message, html) => {
            if (!campOf(message) || game.user.isGM) return;
            for (const el of html.querySelectorAll("[data-camp-action]")) {
                const id = el.dataset.campActor;
                if (id && fromUuidSync(id)?.isOwner) continue;
                if (!id) { el.remove(); continue; }
                const wait = document.createElement("div");
                wait.style.cssText = "margin:3px 0;padding:4px 8px;font-style:italic;opacity:0.8";
                wait.textContent = el.dataset.campWaiting ?? "";
                el.replaceWith(wait);
            }
        });
    });
    Hooks.once("ready", () => {
        if (game.system.id !== "dolmenwood") return;
        document.addEventListener("click", async event => {
            const el = event.target.closest?.("[data-camp-action]");
            if (!el) return;
            event.preventDefault();
            event.stopPropagation();
            const message = game.messages.get(el.closest("[data-message-id]")?.dataset.messageId);
            if (!campOf(message)) return;
            const kind = el.dataset.campAction;
            try {
                if (GM_ACTIONS[kind]) { if (game.user.isGM) await GM_ACTIONS[kind](message); }
                else await playerRoll(message, kind, el.dataset.campActor);
            } catch (err) {
                console.error(`${MODULE} | camping`, err);
                ui.notifications.error(`Camping failed: ${err.message}`);
            }
        }, true);
        console.log(`${MODULE} | Dolmenwood camping ready`);
    });
}
