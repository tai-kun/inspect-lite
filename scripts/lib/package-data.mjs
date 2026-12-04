function isJsonObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPrivatePackage(packageData) {
  return isJsonObject(packageData) && packageData.private === true;
}

export { isJsonObject, isPrivatePackage };
