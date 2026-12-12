package p

func Init(s *Server) {
	middleware(s)
	s.Listen(3000)
}

func middleware(s *Server) {
	s.Use(logger("dev"))
	s.Use(jsonBody())
	s.Use(cors())
}
