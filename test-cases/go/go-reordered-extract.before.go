package p

func Init(s *Server) {
	s.Use(cors())
	s.Use(jsonBody())
	s.Use(logger("dev"))
	s.Listen(3000)
}
