const pairs = [
    ["ink on card", "#000000", "#ffffff"],
    ["muted on card", "#000000", "#ffffff"],
    ["white on primary", "#ffffff", "#115e59"],
    ["gap on gap background", "#b45309", "#fef3c7"],
    ["success on card", "#166534", "#ffffff"],
    ["error on card", "#b91c1c", "#ffffff"]
];

function channel(hex, index) {
    const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
    return 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
}

function contrast(foreground, background) {
    const lighter = Math.max(luminance(foreground), luminance(background));
    const darker = Math.min(luminance(foreground), luminance(background));
    return (lighter + 0.05) / (darker + 0.05);
}

let failed = false;
for (const [name, foreground, background] of pairs) {
    const ratio = contrast(foreground, background);
    const ok = ratio >= 4.5;
    console.log(`${ok ? "ok" : "fail"} ${name}: ${ratio.toFixed(2)}`);
    failed ||= !ok;
}
if (failed) {
    process.exit(1);
}
