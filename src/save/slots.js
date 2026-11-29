// src/save/slots.js
// Multi-slot save (3 slot).

export const SaveSlots = {
  count: 3,

  save(slot, data) {
// Catatan: prefix "ecobox_save_" adalah kunci penyimpanan (localStorage).
// JANGAN diganti walau nama game sudah menjadi Cove, supaya save
// pemain lama tidak hilang.
    storage.save(`ecobox_save_${slot}`, data);
  },

  load(slot) {
    return storage.load(`ecobox_save_${slot}`);
  },

  list() {
    const slots = [];
    for (let i = 1; i <= this.count; i++) {
      slots.push({ slot: i, hasSave: !!storage.load(`ecobox_save_${i}`) });
    }
    return slots;
  },
};
