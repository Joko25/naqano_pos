/**
 * Smart curated cafe & food photography fallback for Self-Service /order cards
 * when a product doesn't have a custom uploaded photo yet.
 */
const PHOTO_RULES = [
  {
    keys: ['matcha', 'greentea', 'green tea'],
    url: 'https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['taro', 'ube', 'ungu'],
    url: 'https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['choco', 'coklat', 'cokelat', 'mocha', 'milo'],
    url: 'https://images.unsplash.com/photo-1542990253-0d0f5be5f0ed?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['espresso'],
    url: 'https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['americano', 'long black', 'black'],
    url: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['caramel', 'macchiato', 'aren', 'gula aren', 'kopi susu'],
    url: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['cappuccino', 'latte', 'kopi', 'coffee'],
    url: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['teh', 'tea', 'lemon', 'lychee', 'leci', 'jeruk', 'orange', 'squash'],
    url: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['nasi', 'rice', 'bowl'],
    url: 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['mie', 'mi ', 'noodle', 'ramen', 'pasta', 'spaghetti'],
    url: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['fries', 'kentang', 'french'],
    url: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['platter', 'snack', 'nugget', 'sosis', 'ayam', 'chicken', 'wings'],
    url: 'https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=600&q=80',
  },
  {
    keys: ['croissant', 'roti', 'toast', 'pastry', 'cake', 'brownies', 'donut', 'waffle'],
    url: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=600&q=80',
  },
]

const CATEGORY_FALLBACK = {
  kopi: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=600&q=80',
  'non-kopi': 'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=600&q=80',
  makanan: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80',
  camilan: 'https://images.unsplash.com/photo-1621939514649-280e2ee25f60?auto=format&fit=crop&w=600&q=80',
}

export function getProductImage(product) {
  if (product?.imageUrl) return product.imageUrl
  if (product?.image) return product.image

  const name = (product?.name || '').toLowerCase()
  for (const rule of PHOTO_RULES) {
    if (rule.keys.some((k) => name.includes(k))) {
      return rule.url
    }
  }

  const cat = (product?.category || '').toLowerCase()
  for (const [k, url] of Object.entries(CATEGORY_FALLBACK)) {
    if (cat.includes(k)) return url
  }

  return 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=600&q=80'
}
