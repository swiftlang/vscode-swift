// swift-tools-version:6.1
// The swift-tools-version declares the minimum version of Swift required to build this package.

import PackageDescription

let package = Package(
    name: "package-traits",
    products: [
        .library(name: "PackageTraits", targets: ["PackageTraits"]),
    ],
    traits: [
        .trait(name: "Package2", description: "Adds a dependency on package2."),
    ],
    dependencies: [
        .package(path: "../package2"),
    ],
    targets: [
        .target(
            name: "PackageTraits",
            dependencies: [
                .product(name: "package2", package: "package2", condition: .when(traits: ["Package2"])),
            ]
        ),
    ]
)
