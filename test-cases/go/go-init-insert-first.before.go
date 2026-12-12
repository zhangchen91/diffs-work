package p

func init() {
	flag.Parse()
}

func helper() {}

func init() {
	register("alpha", newAlpha)
	register("beta", newBeta)
	register("gamma", newGamma)
}
