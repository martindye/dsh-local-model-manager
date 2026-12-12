/** One reply reservation shared by pressure planning and native admission.
 * The configured floor is a minimum, not permission to shrink the saved model
 * allowance. An explicit output ceiling still bounds the reservation.
 */
export function replyBudget(minimum, ceiling, ...configured) {
  if (!Number.isSafeInteger(minimum) || minimum < 1
    || !Number.isSafeInteger(ceiling) || ceiling < minimum) {
    throw new Error('Invalid reply budget: the output ceiling must cover the positive minimum reply')
  }
  const requested = configured.find(value => Number.isSafeInteger(value) && value > 0) ?? minimum
  return Math.min(ceiling, Math.max(minimum, requested))
}
