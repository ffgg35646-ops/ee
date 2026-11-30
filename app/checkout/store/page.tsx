import { redirect } from 'next/navigation';

export default function LegacyCheckoutRoute() {
  redirect('/checkout');
}
