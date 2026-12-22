import { watchChallenge } from "./challenge-link";
import { initUi } from "./ui/ui";

initUi();

const challenge = document.getElementById("challenge");
if (challenge) watchChallenge(challenge);
