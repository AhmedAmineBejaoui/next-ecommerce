import {Product} from "@/models/Product";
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
  if ((method === 'GET' && req.query?.id !== undefined && !isObjectId(req.query.id)) ||
      (method === 'PUT' && !isObjectId(req.body._id)) ||
      (method === 'DELETE' && !isObjectId(req.query?.id))) {
    return res.status(400).json({ message: 'Invalid product id' });
  }
  await mongooseConnect();

  if (method === 'GET') {
    if (req.query?.id !== undefined) {
      const product = await Product.findOne({_id: req.query.id});
      if (!product) {
        return res.status(404).json({message: 'Product not found'});
      }
      return res.json(product);
    }

    return res.json(await Product.find());
  }

  if (method === 'POST') {
    const {title, description, price, images, category, properties} = req.body;
    const productDoc = await Product.create({
      title, description, price, images, category, properties,
    });
    return res.status(201).json(productDoc);
  }

  if (method === 'PUT') {
    const {title, description, price, images, category, properties, _id} = req.body;

    const result = await Product.updateOne(
      {_id},
      {title, description, price, images, category, properties},
    );
    if (result.matchedCount === 0) {
      return res.status(404).json({message: 'Product not found'});
    }

    return res.json(true);
  }

  if (method === 'DELETE') {
    const {id} = req.query;

    const result = await Product.deleteOne({_id: id});
    if (result.deletedCount === 0) {
      return res.status(404).json({message: 'Product not found'});
    }

    return res.json(true);
  }

}
