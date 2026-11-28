export const products = [
  {
    id: 'towel', name: '云朵洗脸巾 80 抽', category: '居家日用', price: 19.9,
    image: 'https://images.unsplash.com/photo-1583947582886-f40ec95dd752?auto=format&fit=crop&w=900&q=80',
    description: '柔软亲肤的日常清洁用品。实际材质与规格请以收到商品为准。',
  },
  {
    id: 'cup', name: '便携保温随行杯', category: '日用好物', price: 49,
    image: 'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=900&q=80',
    description: '适合日常出行携带。容量、保温时长及配件信息请购买前向店主确认。',
  },
  {
    id: 'lamp', name: '小鹿夜灯', category: '家居摆件', price: 35.9,
    image: 'https://images.unsplash.com/photo-1540932239986-30128078f3c5?auto=format&fit=crop&w=900&q=80',
    description: '为床头与桌面增添柔和光线。灯具规格与供货情况请以店主确认信息为准。',
  },
  {
    id: 'pet-bottle', name: '宠物外出饮水瓶', category: '宠物用品', price: 29.9,
    image: 'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?auto=format&fit=crop&w=900&q=80',
    description: '外出时方便为宠物补水。适用尺寸和清洁方式请下单前确认。',
  },
  {
    id: 'cat-dog-house', name: '封闭保暖猫狗窝', category: '宠物用品', price: 29.9, stock: 12,
    image: './assets/sourced/cat-dog-house-main.jpg',
    description: '棉质封闭式宠物窝，适合冬季与四季日常使用。下单前请选择颜色和适用尺寸；店铺会在处理订单时再次确认供货。',
    variants: [
      { id: 'brown-s', color: '棕色小熊房子窝', size: 'S码（适合5斤内猫猫/2斤内狗）', stock: 12 },
      { id: 'brown-m', color: '棕色小熊房子窝', size: 'M码（适合15斤内猫猫/6斤内狗）', stock: 12 },
      { id: 'brown-l', color: '棕色小熊房子窝', size: 'L码（适合20斤内猫猫/10斤内狗）', stock: 10 },
      { id: 'grey-s', color: '灰色长耳朵房子窝', size: 'S码（适合5斤内猫猫/2斤内狗）', stock: 12 },
      { id: 'grey-m', color: '灰色长耳朵房子窝', size: 'M码（适合15斤内猫猫/6斤内狗）', stock: 12 },
      { id: 'grey-l', color: '灰色长耳朵房子窝', size: 'L码（适合20斤内猫猫/10斤内狗）', stock: 10 },
      { id: 'green-s', color: '绿色恐龙房子窝', size: 'S码（适合5斤内猫猫/2斤内狗）', stock: 12 },
      { id: 'green-m', color: '绿色恐龙房子窝', size: 'M码（适合15斤内猫猫/6斤内狗）', stock: 12 },
      { id: 'green-l', color: '绿色恐龙房子窝', size: 'L码（适合20斤内猫猫/10斤内狗）', stock: 10 },
    ],
  },
  {
    id: 'stainless-steel-strainer', name: '不锈钢木柄粉篱漏勺', category: '厨房用具', price: 12.9, stock: 20,
    image: './assets/sourced/stainless-steel-strainer-main.jpg',
    description: '不锈钢材质，木柄握持，适合捞面、烫菜与沥水。请选择款式与尺寸；店铺会在处理订单时再次确认货源。',
    variants: [
      { id: 'b-12', color: 'B款直身原木柄', size: '12cm', price: 12.9, stock: 20 },
      { id: 'b-14', color: 'B款直身原木柄', size: '14cm', price: 15.6, stock: 20 },
      { id: 'b-16', color: 'B款直身原木柄', size: '16cm', price: 18.2, stock: 20 },
      { id: 'b-18', color: 'B款直身原木柄', size: '18cm', price: 20.9, stock: 20 },
      { id: 'b-20', color: 'B款直身原木柄', size: '20cm', price: 23.3, stock: 20 },
      { id: 'a-12', color: 'A款斜身红色木柄（加固）', size: '12cm', price: 15.6, stock: 20 },
      { id: 'a-14', color: 'A款斜身红色木柄（加固）', size: '14cm', price: 18.4, stock: 20 },
      { id: 'a-16', color: 'A款斜身红色木柄（加固）', size: '16cm', price: 21.1, stock: 20 },
      { id: 'a-18', color: 'A款斜身红色木柄（加固）', size: '18cm', price: 23.8, stock: 20 },
    ],
  },
  {
    id: 'winter-slippers', name: '厚底加绒保暖棉拖鞋', category: '居家日用', price: 8.35, stock: 20,
    image: './assets/sourced/winter-slippers-main.jpg',
    description: '厚底加绒棉拖鞋，适合秋冬室内家居穿着。下单前请选择适用尺码；店铺会在处理订单时再次确认供货。',
    variants: [
      { id: 'slipper-36-37', size: '36—37（适合35—36）', price: 8.35, stock: 20 },
      { id: 'slipper-38-39', size: '38—39（适合37—38）', price: 8.35, stock: 20 },
      { id: 'slipper-40-41', size: '40—41（适合39—40）', price: 8.35, stock: 20 },
    ],
  },
  {
    id: 'deep-sleep-pet-bed', name: '深睡款保暖半包宠物窝', category: '宠物用品', price: 34.83, stock: 20,
    image: './assets/sourced/deep-sleep-pet-bed-main.webp',
    description: '半包圆窝设计，适合秋冬保暖与日常休息。下单请选择颜色与规格；店铺会在处理订单时再次确认货源。',
    variants: [
      { id: 'yellow-m', color: '花绒圆窝黄色', size: 'M', price: 34.83, stock: 20 },
    ],
  },
];
