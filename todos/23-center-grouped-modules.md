---
status: done
type: task
tags:
  - untagged

---
# center grouped modules

Quando si apre un gruppo i moduli dovrebbero essere automaticamente riposizionati:
- se la bounding box complessiva dei moduli del gruppo non sfora lo schermo, dovrebbero essere riposizionati di modo che il centroide sia al centro dello schermo
- se la bounding box complessiva dei moduli del gruppo e' piu' grande dello schermo, l'angolo in alto a sinistra della bounding box dovrebbe essere in alto a sinistra, con un padding di 50px orizzontali e 100 verticali

Lo stesso algoritmo dovrebbe essere applicato nel momento in cui il gruppo viene creato.