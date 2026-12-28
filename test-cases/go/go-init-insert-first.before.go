package p

func init() {
	register("alpha", newAlpha)
	register("beta", newBeta)
	register("gamma", newGamma)
}

func helper() {}
