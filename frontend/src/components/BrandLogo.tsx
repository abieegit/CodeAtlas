export default function BrandLogo({ size = 32 }: { size?: number }) {
    return (
        <img
            src="/logo.jpg"
            alt="CodeAtlas"
            width={size}
            height={size}
            className="rounded-md object-contain"
        />
    );
}
