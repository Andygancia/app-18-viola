import type { ComponentType } from "react";
import type { StepId } from "@/lib/tutorial/steps";
import {
  AlarmFigure,
  HomeFigure,
  LeaderboardFigure,
  MalusFigure,
  MissionsFigure,
  PointsFigure,
  SettingsFigure,
  SwipeFigure,
} from "./figures";

export type TourId = Extract<StepId, `tour-${string}`>;

/** Each screen of the "giro dell'app": a title, at most two short lines, and its drawing. */
const TOUR: Record<TourId, { title: string; text: string; Figure: ComponentType }> = {
  "tour-home": {
    title: "Home",
    text: "Prima delle missioni aspetti il segnale e proponi canzoni. Poi qui trovi timer e missione attiva.",
    Figure: HomeFigure,
  },
  "tour-allarme": {
    title: "Allarme missione",
    text: "Arriva una missione? Lo schermo si accende, suona e vibra. Tocca «VEDI MISSIONE».",
    Figure: AlarmFigure,
  },
  "tour-missioni": {
    title: "Missioni",
    text: "Invia la prova, foto o testo, e aspetta l'ok dell'host. Occhio a squadre e duelli!",
    Figure: MissionsFigure,
  },
  "tour-malus": {
    title: "Scheda Malus",
    text: "Qualcuno ha infranto una regola? Segnalalo. Un malus ingiusto? Tocca «Contesta».",
    Figure: MalusFigure,
  },
  "tour-classifica": {
    title: "Classifica",
    text: "Resta bloccata tutta la sera. Alla fine l'host la svela, dall'ultimo al primo.",
    Figure: LeaderboardFigure,
  },
  "tour-punti": {
    title: "Punti e avvisi",
    text: "I tuoi punti sono in alto. I BONUS arrivano a sorpresa, gli avvisi nella campanella.",
    Figure: PointsFigure,
  },
  "tour-impostazioni": {
    title: "Impostazioni",
    text: "Tocca l'ingranaggio: soprannome, foto, notifiche, Face ID, audio e animazioni.",
    Figure: SettingsFigure,
  },
  "tour-swipe": {
    title: "Scorri tra le schede",
    text: "Scorri a destra o a sinistra per passare da una scheda all'altra.",
    Figure: SwipeFigure,
  },
};

/** One screen of the app tour: kicker, title, short text, then the drawn phone. */
export function TourStep({ id }: { id: TourId }) {
  const { title, text, Figure } = TOUR[id];
  return (
    <div className="flex flex-1 flex-col gap-2">
      <p className="vv-label">Giro dell&apos;app</p>
      <h1 className="font-display text-2xl font-bold text-vv-text">{title}</h1>
      <p className="text-[15px] leading-snug text-vv-text2">{text}</p>
      <div className="flex flex-1 items-center justify-center pt-2">
        <Figure />
      </div>
    </div>
  );
}
