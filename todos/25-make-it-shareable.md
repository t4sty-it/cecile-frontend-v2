---
status: new
type: task
tags:
  - untagged

---
# make it shareable

Abbiamo bisogno di una pagina di showcase di progetti:

- quando si salva una patch proponiamo di salvarla su github, gitlab, bitbucket... almeno github
- aggiungiamo nella pagina dell'editor una voce di menu "showcase" che mostra un pannello che carica una lista di patch da questi provider, ordinati per popolarita'
- cliccando su uno di questi, mostriamo innanzitutto un messaggio di warning che lista le librerie aggiuntive che verranno scaricate, se la patch potenzialmente registra audio (istanzia un modulo input) e se riproduce audio (istanzia un modulo output). Se l'utente accetta, viene caricata la patch. L'url deve cambiare e contenere l'indirizzo della patch registrata nella hash, di modo che possa essere condivisa
- visitando direttamente l'url con l'hash, deve riproporsi innanzitutto il warning di cui prima, e solo se l'utente accetta si carica la patch.

Dopo la prima versione:

- salvataggio su GitHub: passare dal token incollato (personal access token) a OAuth vero, con una Scaleway Function per lo scambio codice→token (il client_secret non può stare nel sito statico). Codice fatto (`functions/github-oauth`, `infra/github-oauth`); manca: OAuth app di produzione, `terraform apply`, `env/.env.production` con client ID e `token_url`, deploy
- aggiungere GitLab come provider (ricerca per topic `cecile-patch` ordinata per stelle + lettura raw, entrambe senza auth e con CORS)
