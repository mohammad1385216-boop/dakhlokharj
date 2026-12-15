const Money = {
  toRial(amount, unit) {
    const n = Number(amount);
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("مبلغ باید عدد صحیح و مثبت باشد.");
    const rial = unit === "toman" ? n * 10 : n;
    if (!Number.isSafeInteger(rial)) throw new Error("مبلغ واردشده بیش از حد مجاز است.");
    return rial;
  },
  fromRial(rial, unit) { return unit === "toman" ? rial / 10 : rial; },
  format(rial, unit = "toman") {
    const value = this.fromRial(rial, unit);
    const fractionDigits = Number.isInteger(value) ? 0 : 1;
    return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: fractionDigits, minimumFractionDigits: 0 }).format(value) + (unit === "toman" ? " تومان" : " ریال");
  }
};
