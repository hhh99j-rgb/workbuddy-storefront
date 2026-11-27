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
    image: 'https://cbu01.alicdn.com/img/ibank/O1CN01fbdgKC2GIOXonlR6O_!!2220693708992-0-cib.jpg',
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
];
