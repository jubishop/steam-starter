import type { Screens } from "../engine/app";
import { MAX_PLAYERS, type Session } from "../engine/session";
import type { ArenaRules } from "./arena-rules";
import { PLAYER_COLORS } from "./arena-view";

const MARKUP = `
  <section class="hud">
    <span class="players"></span>
    <span class="score"></span>
    <span class="wave"></span>
  </section>
  <section class="overlay">
    <h1></h1>
    <p class="text"></p>
  </section>
  <p class="status"></p>
`;

/** The sample's menus and in-game display. */
export class ArenaScreens implements Screens {
  private readonly players: HTMLElement;
  private readonly score: HTMLElement;
  private readonly wave: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly text: HTMLElement;
  private readonly status: HTMLElement;
  private readonly playerLabels: HTMLElement[];

  constructor(
    root: HTMLElement,
    private readonly title: string,
    private readonly rules: ArenaRules,
  ) {
    root.innerHTML = MARKUP;
    const find = (selector: string): HTMLElement => {
      const element = root.querySelector<HTMLElement>(selector);
      if (!element) {
        throw new Error(`Missing ${selector} in the sample's screens.`);
      }
      return element;
    };
    this.players = find(".players");
    this.score = find(".score");
    this.wave = find(".wave");
    this.overlay = find(".overlay");
    this.heading = find("h1");
    this.text = find(".text");
    this.status = find(".status");
    this.playerLabels = PLAYER_COLORS.map((color) => {
      const label = document.createElement("span");
      label.style.color = `#${color.toString(16).padStart(6, "0")}`;
      this.players.append(label);
      return label;
    });
  }

  show(session: Session, connectedControllers: number): void {
    this.overlay.classList.toggle("hidden", session.phase === "playing");
    switch (session.phase) {
      case "lobby":
        this.showOverlay(this.title, `A: Join · B: Leave\n${describeSeats(session)}\nStart: Begin`);
        break;
      case "paused":
        this.showPaused(session);
        break;
      case "results":
        this.showOverlay(
          "Team down",
          `Score ${this.rules.score.toLocaleString()}\nA: Play again · B: Change players`,
        );
        break;
      case "playing":
        break;
    }
    // Browsers hide a controller until one of its buttons is pressed.
    setText(
      this.status,
      connectedControllers === 0
        ? "Press any button on your controller"
        : `Controllers: ${connectedControllers}`,
    );
    this.status.classList.toggle("hidden", session.phase === "playing");
  }

  update(): void {
    for (const [slot, label] of this.playerLabels.entries()) {
      const player = this.rules.players.find((candidate) => candidate.slot === slot);
      setText(label, player ? `P${slot + 1} ${player.health > 0 ? player.health : "down"}` : "");
    }
    setText(this.score, `Score ${this.rules.score.toString().padStart(6, "0")}`);
    setText(this.wave, `Wave ${this.rules.wave}`);
  }

  private showPaused(session: Session): void {
    const missing = session.missingSeats.map(({ slot }) => `P${slot + 1}`);
    if (missing.length === 0) {
      this.showOverlay("Paused", "Start: Continue · B: Change players");
      return;
    }
    const others = missing.length < session.seats.length ? "\nStart: Continue without them" : "";
    this.showOverlay(
      `${missing.join(" and ")} disconnected`,
      `Reconnect, or press A on another controller${others}\nB: Change players`,
    );
  }

  private showOverlay(heading: string, text: string): void {
    setText(this.heading, heading);
    setText(this.text, text);
  }
}

function describeSeats(session: Session): string {
  const taken = new Set(session.seats.map(({ slot }) => slot));
  return Array.from({ length: MAX_PLAYERS }, (_, slot) => `P${slot + 1} ${taken.has(slot) ? "ready" : "—"}`).join(
    " · ",
  );
}

/** Changing text makes the browser lay the page out again, so skip it when nothing changed. */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) {
    element.textContent = text;
  }
}
