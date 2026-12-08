import AsyncStorage from '@react-native-async-storage/async-storage'
import { changeQuantity, localities } from '@lastcart/shared'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export const useShop = create(persist(set => ({
  locality: localities[0],
  saved: [],
  cart: {},
  listings: {},
  checkoutKeys: {},
  setLocality: locality => set({ locality }),
  toggleSaved: deal => set(state => ({
    saved: state.saved.includes(deal.id) ? state.saved.filter(item => item !== deal.id) : [...state.saved, deal.id],
    listings: { ...state.listings, [deal.id]: deal },
  })),
  change: (deal, delta) => set(state => ({
    cart: changeQuantity(state.cart, deal, delta),
    listings: { ...state.listings, [deal.id]: deal },
  })),
  retainCheckout: (signature, key) => set(state => ({ checkoutKeys: { ...state.checkoutKeys, [signature]: key } })),
  completeCheckout: (signature, items) => set(state => {
    const cart = { ...state.cart }
    const checkoutKeys = { ...state.checkoutKeys }
    delete checkoutKeys[signature]
    for (const { batchId, quantity } of items) {
      const remainder = (cart[batchId] ?? 0) - quantity
      if (remainder > 0) cart[batchId] = remainder
      else delete cart[batchId]
    }
    return { cart, checkoutKeys }
  }),
}), {
  name: 'lastcart-demo-v1',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: ({ locality, saved, cart, listings, checkoutKeys }) => ({ locality, saved, cart, listings, checkoutKeys }),
}))
