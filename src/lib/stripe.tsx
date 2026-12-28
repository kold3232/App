// Phone builds use Stripe's native payment sheet. The web build picks up
// stripe.web.tsx instead, because the native module does not exist in a browser.
export { StripeProvider, useStripe } from '@stripe/stripe-react-native';
