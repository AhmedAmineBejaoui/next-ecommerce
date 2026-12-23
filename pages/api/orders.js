import {mongooseConnect} from "@/lib/mongoose";
import {Order} from "@/models/Order";
import {isAdminRequest} from "@/pages/api/auth/[...nextauth]";
import { allowMethod } from "@/lib/api-safety.mjs";

export default async function handler(req,res) {
  if (!allowMethod(req, res, ['GET'])) return;
  if (!await isAdminRequest(req, res)) return;
  await mongooseConnect();
  return res.json(await Order.find().sort({createdAt:-1}));
}
