/** What a status triggers, said the way you would explain it to a newcomer */
import type { StatusRole } from '../../../shared/statuses';
import { tr } from '../../../shared/i18n';

export const BEHAVIOUR: Record<StatusRole, string> = {
  to_call: tr('They’re in your calls to make.'),
  no_answer: tr('No one picked up: they’re back in your calls two days later.'),
  call_back: tr('They’re back in your calls on the date you choose.'),
  interested: tr('They want to know more: write to them, or call them back.'),
  emailed: tr(
    'Sets itself when you write to them before knowing what they think. You’re waiting for their reply.',
  ),
  converted: tr('They’ve paid. Set by itself as soon as you record a payment.'),
  not_interested: tr('They said no: no more calls or emails, and their reason is kept.'),
  do_not_contact: tr('No more calls or emails at all.'),
  custom: tr('You look after them yourself: no calls or emails planned.'),
};
