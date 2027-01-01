import { Redirect } from 'expo-router';

/** Where sign-in lands. The waiting session has already read the address by the time this renders. */
export default function OAuth() {
  return <Redirect href="/settings" />;
}
