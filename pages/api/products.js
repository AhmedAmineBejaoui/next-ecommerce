import {Product} from "@/models/Product";
import {mongooseConnect} from "@/lib/mongoose";
import {isAdminRequest} from "@/pages/api/auth/[...nextauth]";

const allowedMethods = ['GET', 'POST', 'PUT', 'DELETE'];

export default async function handle(req, res) {
  const {method} = req;
  await mongooseConnect();
  await isAdminRequest(req, res);

  if (method === 'GET') {
    if (req.query?.id) {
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
    if (!_id) {
      return res.status(400).json({message: 'Product id is required'});
    }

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
    if (!id) {
      return res.status(400).json({message: 'Product id is required'});
    }

    const result = await Product.deleteOne({_id: id});
    if (result.deletedCount === 0) {
      return res.status(404).json({message: 'Product not found'});
    }

    return res.json(true);
  }

  res.setHeader('Allow', allowedMethods);
  return res.status(405).json({message: `Method ${method} not allowed`});
}
