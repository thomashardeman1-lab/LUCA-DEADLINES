# LUCA Deadlines

Een persoonlijke deadline-app in Apple-stijl: een lijst en een tijdlijn van opdrachten, toetsen, jury's en examens, met een kleur per vak en meldingen als een deadline nadert.

**Openen:** https://thomashardeman1-lab.github.io/LUCA-DEADLINES/

## Als app installeren
- **Mac, Safari:** Archief > Voeg toe aan Dock.
- **Mac, Chrome of Edge:** klik op het installeer-icoon rechts in de adresbalk.
- **iPhone of iPad:** Safari > Deel > Zet op beginscherm.

Daarna zet je in de app **meldingen** aan (Instellingen, het tandwiel).

## Privacy
- De gegevens staan alleen **versleuteld** in `data.enc.json` (AES-256-GCM, sleutel afgeleid met PBKDF2). De sleutel staat niet in deze repository; je voert hem één keer in op elk toestel en hij blijft alleen daar bewaard.
- Vinkjes en eigen tussendeadlines blijven op je eigen toestel.
- De app leest alleen; er wordt nooit iets ingediend of gewijzigd in Toledo.
- `noindex`: zoekmachines nemen de pagina niet op.

## Bijwerken
`data.enc.json` wordt automatisch vernieuwd door een geplande taak (07:47 en 18:47, Belgische tijd) die Toledo alleen-lezend uitleest via de eigen ingelogde browser. De app haalt de nieuwste versie op bij het openen en elk half uur.
