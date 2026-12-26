import { useSyncExternalStore } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { localities } from '@lastcart/shared'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export const useShop = create(persist(set => ({
  appearance: 'dark',
  language: 'en',
  shopperTermsVersion: null,
  acceptShopperTerms: shopperTermsVersion => set({ shopperTermsVersion }),
  setAppearance: appearance => set({ appearance }),
  setLanguage: language => set({ language }),
  entryRole: null,
  setEntryRole: entryRole => set({ entryRole }),
  locality: localities[0],
  setLocality: locality => set({ locality, place: null }),
  place: null,
  radius: 10,
  recentPlaces: [],
  recentSearches: [],
  setPlace: place => set(state => {
    if (!place || place.gps) return { place }
    const filtered = state.recentPlaces.filter(item => item.label !== place.label)
    return { place, recentPlaces: [{ label: place.label, coordinates: place.coordinates }, ...filtered].slice(0, 5) }
  }),
  clearRecentPlaces: () => set({ recentPlaces: [] }),
  addRecentSearch: raw => set(state => {
    const term = raw.trim()
    if (term.length < 2) return state
    const filtered = state.recentSearches.filter(item => item.toLowerCase() !== term.toLowerCase())
    return { recentSearches: [term, ...filtered].slice(0, 6) }
  }),
  clearRecentSearches: () => set({ recentSearches: [] }),
  setRadius: radius => set({ radius }),
  saved: [],
  listings: {},
  toggleSaved: deal => set(state => {
    const removing = state.saved.includes(deal.id)
    const saved = removing ? state.saved.filter(item => item !== deal.id) : [...state.saved, deal.id]
    const listings = { ...state.listings }
    if (removing) delete listings[deal.id]
    else listings[deal.id] = deal
    return { saved, listings }
  }),
  clearSaved: () => set({ saved: [], listings: {} }),
  savedShopAddresses: {},
  saveShopAddress: (shopId, address) => set(state => ({
    savedShopAddresses: shopId ? { ...state.savedShopAddresses, [shopId]: address } : state.savedShopAddresses,
  })),
  clearShopAddresses: () => set({ savedShopAddresses: {} }),
  listingDrafts: {},
  saveListingDraft: (shopId, draft) => set(state => ({
    listingDrafts: shopId ? { ...state.listingDrafts, [shopId]: draft } : state.listingDrafts,
  })),
  clearListingDraft: shopId => set(state => {
    if (!shopId || !(shopId in state.listingDrafts)) return state
    const next = { ...state.listingDrafts }
    delete next[shopId]
    return { listingDrafts: next }
  }),
}), {
  name: 'lastcart-demo-v1',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: ({ shopperTermsVersion, appearance, language, entryRole, locality, place, radius, recentPlaces, recentSearches, saved, listings, savedShopAddresses, listingDrafts }) => ({
    shopperTermsVersion, appearance, language, entryRole, locality, place, radius, recentPlaces, recentSearches, saved, listings, savedShopAddresses, listingDrafts,
  }),
}))

function subscribeToHydration(notify) {
  return useShop.persist.onFinishHydration(notify)
}

export function useEntryRole() {
  const ready = useSyncExternalStore(subscribeToHydration, useShop.persist.hasHydrated, () => false)
  const role = useShop(state => state.entryRole)
  return { ready, role }
}
