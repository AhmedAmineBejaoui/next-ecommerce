import {Category} from "@/models/Category";
import {mongooseConnect} from "@/lib/mongoose";
import {isAdminRequest} from "@/pages/api/auth/[...nextauth]";
import { allowMethod, isObjectId, isRecord } from "@/lib/api-safety.mjs";

const allowedMethods = ['GET', 'POST', 'PUT', 'DELETE'];

export default async function handle(req, res) {
  const {method} = req;
  if (!allowMethod(req, res, allowedMethods)) return;
  if (!await isAdminRequest(req, res)) return;
  if (['POST', 'PUT'].includes(method) && !isRecord(req.body)) {
    return res.status(400).json({ message: 'A JSON object is required' });
  }
  if ((method === 'PUT' && !isObjectId(req.body._id)) ||
      (method === 'DELETE' && !isObjectId(req.query?._id))) {
    return res.status(400).json({ message: 'Invalid category id' });
  }
  if (['POST', 'PUT'].includes(method) && req.body.parentCategory != null &&
      req.body.parentCategory !== '' && !isObjectId(req.body.parentCategory)) {
    return res.status(400).json({ message: 'Invalid parent category id' });
  }
  await mongooseConnect();

  if (method === 'GET') {
    return res.json(await Category.find().populate('parent'));
  }

  if (method === 'POST') {
    const {name,parentCategory,properties} = req.body;
    const categoryDoc = await Category.create({
      name,
      parent: parentCategory || undefined,
      properties,
    });
    res.json(categoryDoc);
  }

  if (method === 'PUT') {
    const {name,parentCategory,properties,_id} = req.body;
    const categoryDoc = await Category.updateOne({_id},{
      name,
      parent: parentCategory || undefined,
      properties,
    });
    res.json(categoryDoc);
  }

  if (method === 'DELETE') {
    const {_id} = req.query;
    await Category.deleteOne({_id});
    res.json('ok');
  }
}