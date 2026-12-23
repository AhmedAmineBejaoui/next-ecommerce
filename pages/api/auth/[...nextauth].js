import NextAuth, {getServerSession} from 'next-auth'
import GoogleProvider from 'next-auth/providers/google'
import {MongoDBAdapter} from "@next-auth/mongodb-adapter";
import clientPromise from "@/lib/mongodb";

import { canGoogleSignIn, createAdminGuard, isAdminEmail } from "@/lib/admin-policy.mjs";

export const authOptions = {
  secret: process.env.SECRET,
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_ID,
      clientSecret: process.env.GOOGLE_SECRET
    }),
  ],
  adapter: MongoDBAdapter(clientPromise),
  callbacks: {
    signIn: (params) => canGoogleSignIn(params),
    session: ({ session }) => {
      if (session.user) session.user.isAdmin = isAdminEmail(session.user.email);
      return session;
    },
  },
};

export default NextAuth(authOptions);

export const isAdminRequest = createAdminGuard((req, res) => getServerSession(req, res, authOptions));
