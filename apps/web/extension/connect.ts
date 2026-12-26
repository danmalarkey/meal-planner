import { openMealPlanner, requestMealPlanner } from './account';

const status = document.querySelector<HTMLElement>('#connect-status')!;
const connect = document.querySelector<HTMLButtonElement>('#connect')!;
const retry = document.querySelector<HTMLButtonElement>('#retry')!;
let checking: Promise<void> | undefined;

connect.addEventListener('click', () => void openMealPlanner('/signin'));
retry.addEventListener('click', () => void checkAccount());
window.addEventListener('focus', () => void checkAccount());
void checkAccount();

function checkAccount(): Promise<void> {
  checking ??= requestMealPlanner('account', {})
    .then((account) => {
      connect.hidden = !!account;
      retry.hidden = true;
      status.textContent = account
        ? `Connected to ${account.householdName}. You’re ready to save recipes from Chrome.`
        : 'Sign in to Meal Planner once, then return here.';
    })
    .catch((error: Error) => {
      connect.hidden = true;
      retry.hidden = false;
      status.textContent = error.message;
    })
    .finally(() => { checking = undefined; });
  return checking;
}
